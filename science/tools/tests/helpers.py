"""Shared helpers: synthetic CellML documents for the tests."""
import os
import sys

TOOLS = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if TOOLS not in sys.path:
    sys.path.insert(0, TOOLS)

CELLML10 = 'http://www.cellml.org/cellml/1.0#'
CELLML11 = 'http://www.cellml.org/cellml/1.1#'
MATHML = 'http://www.w3.org/1998/Math/MathML'


def math(*equations):
    return '<math xmlns="%s">%s</math>' % (MATHML, ''.join(equations))


def eq(lhs, rhs):
    return '<apply><eq/>%s%s</apply>' % (lhs, rhs)


def ci(name):
    return '<ci>%s</ci>' % name


def cn(value):
    return '<cn>%s</cn>' % value


def ddt(name):
    return '<apply><diff/><bvar><ci>time</ci></bvar><ci>%s</ci></apply>' % name


def model(components, connections='', ns=CELLML10, extra=''):
    """A CellML document with an `environment` component providing time."""
    return (
        '<?xml version="1.0"?>\n<model xmlns="%s" name="synthetic">%s'
        '<component name="environment"><variable name="time" public_interface="out" units="second"/></component>'
        '%s%s</model>' % (ns, extra, components, connections)
    )


def connect(c1, c2, *pairs):
    maps = ''.join('<map_variables variable_1="%s" variable_2="%s"/>' % p for p in pairs)
    return '<connection><map_components component_1="%s" component_2="%s"/>%s</connection>' % (c1, c2, maps)


def two_component_model():
    """A decay state in `cell` driven by a rate constant in `params`, read through a connection."""
    comps = (
        '<component name="params">'
        '<variable name="k" initial_value="0.5" public_interface="out" units="per_second"/>'
        '<variable name="unused" initial_value="3" units="dimensionless"/>'
        '</component>'
        '<component name="cell">'
        '<variable name="time" public_interface="in" units="second"/>'
        '<variable name="k" public_interface="in" units="per_second"/>'
        '<variable name="x" initial_value="2" units="dimensionless"/>'
        '<variable name="rate" units="per_second"/>'
        + math(eq('<ci>rate</ci>', '<apply><minus/><apply><times/><ci>k</ci><ci>x</ci></apply></apply>'),
               eq(ddt('x'), '<ci>rate</ci>'))
        + '</component>'
    )
    conns = connect('environment', 'cell', ('time', 'time')) + connect('params', 'cell', ('k', 'k'))
    return model(comps, conns)
