import os
import tempfile
import unittest

import helpers
from helpers import ci, cn, connect, ddt, eq, math, model

from cellml import CellMLError, parse_string, plan_model


class ParserTests(unittest.TestCase):
    def test_canonical_names_and_classes(self):
        m = parse_string(helpers.two_component_model())
        self.assertEqual(m.time, 'environment__time')
        self.assertEqual(m.states, ['cell__x'])
        # the constant is named after the component that owns its value, and merged across the connection
        self.assertIn('params__k', m.variables)
        self.assertNotIn('cell__k', m.variables)
        self.assertEqual(m.variables['params__k'].initial, 0.5)
        self.assertEqual(m.variables['params__k'].units, 'per_second')
        self.assertEqual(m.parameters, ['params__k', 'params__unused'])
        self.assertEqual(m.assigns['cell__rate'].__class__.__name__, 'Op')
        self.assertEqual(m.initial['cell__x'], 2.0)

    def test_equations_are_expression_trees_not_strings(self):
        m = parse_string(helpers.two_component_model())
        expr = m.odes['cell__x']
        self.assertEqual(expr.__class__.__name__, 'Var')
        self.assertEqual(expr.name, 'cell__rate')

    def test_dependency_analysis_is_by_variable_not_substring(self):
        # `v` is a substring of `vv`; substring matching would wrongly make `a` depend on `vv`
        comps = (
            '<component name="m">'
            '<variable name="time" public_interface="in" units="second"/>'
            '<variable name="v" initial_value="1" units="dimensionless"/>'
            '<variable name="vv" initial_value="2" units="dimensionless"/>'
            '<variable name="a" units="dimensionless"/><variable name="s" initial_value="0" units="dimensionless"/>'
            + math(eq(ci('a'), '<apply><plus/><ci>v</ci><cn>1</cn></apply>'), eq(ddt('s'), ci('a')))
            + '</component>'
        )
        m = parse_string(model(comps, connect('environment', 'm', ('time', 'time'))))
        from cellml.expr import free_vars
        self.assertEqual(free_vars(m.assigns['m__a']), {'m__v'})

    def test_cellml_1_1_namespace_accepted(self):
        xml = helpers.two_component_model().replace(helpers.CELLML10, helpers.CELLML11)
        self.assertEqual(parse_string(xml).states, ['cell__x'])

    def test_import_is_rejected(self):
        xml = model('', extra='<import xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="other.cellml"/>',
                    ns=helpers.CELLML11)
        with self.assertRaisesRegex(CellMLError, 'import'):
            parse_string(xml)

    def test_unit_mismatch_across_connection_is_rejected(self):
        xml = helpers.two_component_model().replace(
            '<variable name="k" public_interface="in" units="per_second"/>',
            '<variable name="k" public_interface="in" units="per_minute"/>')
        with self.assertRaisesRegex(CellMLError, 'units'):
            parse_string(xml)

    def test_diff_with_two_different_time_variables_is_rejected(self):
        comps = (
            '<component name="m">'
            '<variable name="time" public_interface="in" units="second"/>'
            '<variable name="tau" initial_value="0" units="second"/>'
            '<variable name="s" initial_value="0" units="dimensionless"/>'
            '<variable name="r" initial_value="0" units="dimensionless"/>'
            + math(eq(ddt('s'), cn(1)),
                   eq('<apply><diff/><bvar><ci>tau</ci></bvar><ci>r</ci></apply>', cn(1)))
            + '</component>'
        )
        with self.assertRaisesRegex(CellMLError, 'time'):
            parse_string(model(comps, connect('environment', 'm', ('time', 'time'))))

    def test_unsupported_element_names_element_and_component(self):
        comps = (
            '<component name="m">'
            '<variable name="time" public_interface="in" units="second"/>'
            '<variable name="s" initial_value="0" units="dimensionless"/>'
            + math(eq(ddt('s'), '<apply><factorial/><cn>3</cn></apply>'))
            + '</component>'
        )
        with self.assertRaises(CellMLError) as ctx:
            parse_string(model(comps, connect('environment', 'm', ('time', 'time'))))
        self.assertIn('factorial', str(ctx.exception))
        self.assertIn('m', str(ctx.exception))

    def test_assignment_cycle_is_rejected_and_listed(self):
        comps = (
            '<component name="m">'
            '<variable name="time" public_interface="in" units="second"/>'
            '<variable name="s" initial_value="0" units="dimensionless"/>'
            '<variable name="a" units="dimensionless"/><variable name="b" units="dimensionless"/>'
            + math(eq(ci('a'), '<apply><plus/><ci>b</ci><cn>1</cn></apply>'),
                   eq(ci('b'), '<apply><plus/><ci>a</ci><cn>1</cn></apply>'),
                   eq(ddt('s'), ci('a')))
            + '</component>'
        )
        m = parse_string(model(comps, connect('environment', 'm', ('time', 'time'))))
        with self.assertRaises(CellMLError) as ctx:
            plan_model(m, {})
        msg = str(ctx.exception)
        self.assertIn('cycl', msg)
        self.assertIn('m__a', msg)
        self.assertIn('m__b', msg)

    def test_implicit_equation_is_planned_after_its_inputs(self):
        # 0 = x^2 - p  (unknown x, parameter p), then y = x + 1 must come after the solve
        comps = (
            '<component name="m">'
            '<variable name="time" public_interface="in" units="second"/>'
            '<variable name="s" initial_value="0" units="dimensionless"/>'
            '<variable name="p" initial_value="4" units="dimensionless"/>'
            '<variable name="x" units="dimensionless"/><variable name="y" units="dimensionless"/>'
            + math(eq(cn(0), '<apply><minus/><apply><power/><ci>x</ci><cn>2</cn></apply><ci>p</ci></apply>'),
                   eq(ci('y'), '<apply><plus/><ci>x</ci><cn>1</cn></apply>'),
                   eq(ddt('s'), ci('y')))
            + '</component>'
        )
        m = parse_string(model(comps, connect('environment', 'm', ('time', 'time'))))
        plan = plan_model(m, {'m__x': {'guess': 1.0}})
        kinds = [(s.kind, s.name) for s in plan.steps]
        self.assertEqual(kinds, [('solve', 'm__x'), ('assign', 'm__y')])

    def test_implicit_equation_with_two_unknowns_is_rejected(self):
        comps = (
            '<component name="m">'
            '<variable name="time" public_interface="in" units="second"/>'
            '<variable name="s" initial_value="0" units="dimensionless"/>'
            '<variable name="x" units="dimensionless"/><variable name="z" units="dimensionless"/>'
            + math(eq(cn(0), '<apply><minus/><ci>x</ci><ci>z</ci></apply>'), eq(ddt('s'), ci('x')))
            + '</component>'
        )
        m = parse_string(model(comps, connect('environment', 'm', ('time', 'time'))))
        with self.assertRaises(CellMLError):
            plan_model(m, {})


if __name__ == '__main__':
    unittest.main()
