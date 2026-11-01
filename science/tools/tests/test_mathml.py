"""Every supported MathML element: tree -> Python (checked against `math`), and tree -> Rust (compiled and run)."""
import math as m
import os
import shutil
import subprocess
import tempfile
import unittest

import helpers
from helpers import ci, cn, connect, ddt, eq, math, model

from cellml import CellMLError, generate_rust, parse_string
from cellml.emit_python import to_python

A, B, C = 0.7, 2.5, -1.3   # values of the constants a, b, c in the synthetic model


STUB = 'pub trait OdeSystem { fn dim(&self) -> usize; fn rhs(&self, t: f64, y: &[f64], dy: &mut [f64]); }\n'


def compile_rust(test, d, main_src, module_name, module_src):
    """Compile main_src + the generated module against a stub `solver` crate; return the executable path."""
    with open(os.path.join(d, 'solver.rs'), 'w') as f:
        f.write(STUB)
    proc = subprocess.run(['rustc', '--edition', '2021', '--crate-type', 'rlib', '--crate-name', 'solver',
                           '-o', os.path.join(d, 'libsolver.rlib'), os.path.join(d, 'solver.rs')],
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True)
    test.assertEqual(proc.returncode, 0, proc.stderr)
    with open(os.path.join(d, module_name + '.rs'), 'w') as f:
        f.write(module_src)
    with open(os.path.join(d, 'main.rs'), 'w') as f:
        f.write(main_src)
    exe = os.path.join(d, 'prog')
    proc = subprocess.run(['rustc', '--edition', '2021', '-D', 'warnings', '-O', '--extern', 'solver=' + os.path.join(d, 'libsolver.rlib'),
                           '-o', exe, os.path.join(d, 'main.rs')],
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True)
    test.assertEqual(proc.returncode, 0, proc.stderr)
    return exe


def ap(op, *args):
    return '<apply><%s/>%s</apply>' % (op, ''.join(args))


a, b, c = ci('a'), ci('b'), ci('c')


def when(cond, yes=1.0, no=0.0):
    return '<piecewise><piece>%s%s</piece><otherwise>%s</otherwise></piecewise>' % (cn(yes), cond, cn(no))


def nan_equal_cases():
    """(name, mathml, expected). Expected values use only Python's math module."""
    cases = [
        ('plus', ap('plus', a, b, c), A + B + C),
        ('plus_unary', ap('plus', a), A),
        ('minus_unary', ap('minus', a), -A),
        ('minus_binary', ap('minus', a, b), A - B),
        ('times', ap('times', a, b, c), A * B * C),
        ('divide', ap('divide', a, b), A / B),
        ('power_real', ap('power', a, b), A ** B),
        ('power_int_literal', ap('power', c, cn(3)), C ** 3),
        ('power_neg_int_literal', ap('power', b, ap('minus', cn(2))), B ** -2),
        ('root_default', ap('root', b), m.sqrt(B)),
        ('root_degree3', '<apply><root/><degree><cn>3</cn></degree>%s</apply>' % b, B ** (1 / 3)),
        ('root_degree_var', '<apply><root/><degree>%s</degree>%s</apply>' % (a, b), B ** (1 / A)),
        ('exp', ap('exp', a), m.exp(A)),
        ('ln', ap('ln', b), m.log(B)),
        ('log_default', ap('log', b), m.log10(B)),
        ('log_base2', '<apply><log/><logbase><cn>2</cn></logbase>%s</apply>' % b, m.log(B, 2)),
        ('log_base_var', '<apply><log/><logbase>%s</logbase>%s</apply>' % (b, b), 1.0),
        ('abs', ap('abs', c), abs(C)),
        ('floor', ap('floor', c), float(m.floor(C))),
        ('ceiling', ap('ceiling', c), float(m.ceil(C))),
        ('min', ap('min', a, b, c), min(A, B, C)),
        ('max', ap('max', a, b, c), max(A, B, C)),
        ('rem', ap('rem', cn(5.5), cn(2)), m.fmod(5.5, 2)),
        ('rem_negative', ap('rem', cn(-5.5), cn(2)), m.fmod(-5.5, 2)),
        ('sin', ap('sin', a), m.sin(A)),
        ('cos', ap('cos', a), m.cos(A)),
        ('tan', ap('tan', a), m.tan(A)),
        ('arcsin', ap('arcsin', a), m.asin(A)),
        ('arccos', ap('arccos', a), m.acos(A)),
        ('arctan', ap('arctan', a), m.atan(A)),
        ('sinh', ap('sinh', a), m.sinh(A)),
        ('cosh', ap('cosh', a), m.cosh(A)),
        ('tanh', ap('tanh', a), m.tanh(A)),
        ('eq_false', when(ap('eq', a, b)), 0.0),
        ('eq_true', when(ap('eq', a, a)), 1.0),
        ('neq', when(ap('neq', a, b)), 1.0),
        ('lt', when(ap('lt', a, b)), 1.0),
        ('gt', when(ap('gt', a, b)), 0.0),
        ('leq', when(ap('leq', a, a)), 1.0),
        ('geq', when(ap('geq', a, b)), 0.0),
        ('and', when(ap('and', ap('lt', a, b), ap('gt', a, c))), 1.0),
        ('and_false', when(ap('and', ap('lt', a, b), ap('gt', a, b))), 0.0),
        ('or', when(ap('or', ap('gt', a, b), ap('gt', a, c))), 1.0),
        ('not', when(ap('not', ap('gt', a, b))), 1.0),
        ('xor', when(ap('xor', ap('lt', a, b), ap('lt', a, c))), 1.0),
        ('xor_both', when(ap('xor', ap('lt', a, b), ap('lt', a, b))), 0.0),
        ('piecewise_second', '<piecewise><piece>%s%s</piece><piece>%s%s</piece><otherwise>%s</otherwise></piecewise>'
         % (cn(10), ap('gt', a, b), cn(20), ap('lt', a, b), cn(30)), 20.0),
        ('piecewise_otherwise', '<piecewise><piece>%s%s</piece><otherwise>%s</otherwise></piecewise>'
         % (cn(10), ap('gt', a, b), cn(30)), 30.0),
        ('piecewise_no_otherwise_nan', '<piecewise><piece>%s%s</piece></piecewise>' % (cn(10), ap('gt', a, b)), float('nan')),
        ('const_pi', '<pi/>', m.pi),
        ('const_e', '<exponentiale/>', m.e),
        ('const_true', when('<true/>'), 1.0),
        ('const_false', when('<false/>'), 0.0),
        ('const_infinity', ap('divide', cn(1), '<infinity/>'), 0.0),
        ('const_notanumber', '<notanumber/>', float('nan')),
        ('cn_plain', cn('0.1'), 0.1),
        ('cn_plain_exponent_text', cn('1.25e-3'), 1.25e-3),
        ('cn_integer', '<cn type="integer">42</cn>', 42.0),
        ('cn_e_notation', '<cn type="e-notation">1.5<sep/>-3</cn>', 1.5e-3),
        ('cn_e_notation_positive', '<cn type="e-notation">2.5<sep/>4</cn>', 2.5e4),
        ('cn_full_precision', cn('0.1234567890123456789'), 0.1234567890123456789),
        ('cn_with_cellml_units', '<cn xmlns:cellml="%s" cellml:units="dimensionless">2</cn>' % helpers.CELLML10, 2.0),
    ]
    return cases


def build_model(cases):
    variables = ''.join('<variable name="r_%s" units="dimensionless"/>' % n for n, _, _ in cases)
    equations = [eq(ci('r_' + n), x) for n, x, _ in cases] + [eq(ddt('s'), cn(1))]
    comps = (
        '<component name="main">'
        '<variable name="time" public_interface="in" units="second"/>'
        '<variable name="s" initial_value="0" units="dimensionless"/>'
        '<variable name="a" initial_value="%r" units="dimensionless"/>'
        '<variable name="b" initial_value="%r" units="dimensionless"/>'
        '<variable name="c" initial_value="%r" units="dimensionless"/>%s%s</component>'
        % (A, B, C, variables, math(*equations))
    )
    return model(comps, connect('environment', 'main', ('time', 'time')))


def same(x, y):
    if m.isnan(y):
        return m.isnan(x)
    return abs(x - y) <= 1e-12 * max(1.0, abs(y))


class MathMLTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cases = nan_equal_cases()
        cls.model = parse_string(build_model(cls.cases))

    def test_python_evaluation_of_every_element(self):
        env = {'main__a': A, 'main__b': B, 'main__c': C, 'math': m}
        for name, _, expected in self.cases:
            expr = self.model.assigns['main__r_' + name]
            value = eval(to_python(expr), {'math': m}, env)
            self.assertTrue(same(float(value), expected), '%s: got %r, expected %r' % (name, value, expected))

    def test_every_supported_element_is_covered(self):
        text = ''.join(x for _, x, _ in self.cases)
        for tag in ('plus minus times divide power root exp ln log abs floor ceiling min max rem sin cos tan arcsin '
                    'arccos arctan sinh cosh tanh eq neq lt gt leq geq and or not xor piecewise piece otherwise ci cn '
                    'pi exponentiale true false infinity notanumber sep degree logbase').split():
            self.assertIn('<%s' % tag, text, tag)

    @unittest.skipUnless(shutil.which('rustc'), 'rustc not available')
    def test_rust_output_compiles_and_matches(self):
        src = generate_rust(self.model, 'allops', source_label='synthetic', source_sha='0' * 64)
        names = ['main__r_' + n for n, _, _ in self.cases]
        main = (
            '#![allow(dead_code)]\nmod allops;\n'
            'fn main() {\n'
            '    let model = allops::Model::new();\n'
            '    let mut out = [0.0; %d];\n'
            '    model.compute(0.0, &allops::initial_state(), &mut out);\n'
            '    for (n, v) in allops::ALGEBRAIC_NAMES.iter().zip(out.iter()) { println!("{} {:?}", n, v); }\n'
            '}\n' % len(names)
        )
        with tempfile.TemporaryDirectory() as d:
            exe = compile_rust(self, d, main, 'allops', src)
            out = subprocess.run([exe], stdout=subprocess.PIPE, universal_newlines=True, check=True).stdout
        got = {}
        for line in out.splitlines():
            k, v = line.split()
            got[k] = float(v)
        for name, _, expected in self.cases:
            self.assertTrue(same(got['main__r_' + name], expected), '%s: rust %r, expected %r' % (name, got['main__r_' + name], expected))

    def test_unsupported_element_is_rejected(self):
        with self.assertRaises(CellMLError):
            parse_string(build_model([('x', ap('factorial', a), 0.0)]))


class ImplicitSolveTests(unittest.TestCase):
    """Implicit equations, compiled and run (needs rustc)."""

    def build(self, residual, hints, guess_init=''):
        comps = (
            '<component name="m">'
            '<variable name="time" public_interface="in" units="second"/>'
            '<variable name="s" initial_value="0" units="dimensionless"/>'
            '<variable name="p" initial_value="4" units="dimensionless"/>'
            '<variable name="x" units="dimensionless"%s/><variable name="y" units="dimensionless"/>'
            % guess_init
            + math(eq(cn(0), residual),
                   eq(ci('y'), '<apply><times/><cn>10</cn><ci>x</ci></apply>'),
                   eq(ddt('s'), ci('y')))
            + '</component>'
        )
        mdl = parse_string(model(comps, connect('environment', 'm', ('time', 'time'))))
        return generate_rust(mdl, 'imp', source_label='synthetic', source_sha='0' * 64, hints=hints)

    def run_rust(self, src, body):
        main = '#![allow(dead_code, unused_imports)]\nmod imp;\nuse solver::OdeSystem;\nfn main() {\n    let model = imp::Model::new();\n' + body + '\n}\n'
        with tempfile.TemporaryDirectory() as d:
            exe = compile_rust(self, d, main, 'imp', src)
            return subprocess.run([exe], stdout=subprocess.PIPE, universal_newlines=True, check=True).stdout

    @unittest.skipUnless(shutil.which('rustc'), 'rustc not available')
    def test_newton_solves_and_downstream_assignment_follows(self):
        # x^2 = p  with guess 1  -> x = 2, y = 20
        src = self.build('<apply><minus/><apply><power/><ci>x</ci><cn>2</cn></apply><ci>p</ci></apply>',
                         {'m__x': {'guess': 1.0}})
        out = self.run_rust(src, '    let mut a = [0.0; 2]; model.compute(0.0, &[0.0], &mut a); println!("{:?} {:?}", a[0], a[1]);\n'
                                 '    let mut dy = [0.0]; model.rhs(0.0, &[0.0], &mut dy); println!("{:?}", dy[0]);')
        x, y, dy = [float(v) for v in out.split()]
        self.assertAlmostEqual(x, 2.0, places=11)
        self.assertAlmostEqual(y, 20.0, places=10)
        self.assertAlmostEqual(dy, 20.0, places=10)

    @unittest.skipUnless(shutil.which('rustc'), 'rustc not available')
    def test_bisection_fallback_when_newton_derivative_is_zero(self):
        # (x - 3)^3 = 0 has zero derivative at the guess 3 +- nothing; use a flat start: x^3 - 8 from guess 0 (f' = 0)
        src = self.build('<apply><minus/><apply><power/><ci>x</ci><cn>3</cn></apply><cn>8</cn></apply>',
                         {'m__x': {'guess': 0.0, 'bracket': [-10, 10]}})
        out = self.run_rust(src, '    let mut a = [0.0; 2]; model.compute(0.0, &[0.0], &mut a); println!("{:?}", a[0]);')
        self.assertAlmostEqual(float(out), 2.0, places=10)

    @unittest.skipUnless(shutil.which('rustc'), 'rustc not available')
    def test_failure_gives_nan_derivatives_not_a_panic(self):
        # x^2 + 1 = 0 has no real root
        src = self.build('<apply><plus/><apply><power/><ci>x</ci><cn>2</cn></apply><cn>1</cn></apply>',
                         {'m__x': {'guess': 1.0, 'bracket': [-5, 5]}})
        out = self.run_rust(src, '    let mut dy = [0.0]; model.rhs(0.0, &[0.0], &mut dy); println!("{:?}", dy[0].is_nan());')
        self.assertEqual(out.strip(), 'true')


if __name__ == '__main__':
    unittest.main()
