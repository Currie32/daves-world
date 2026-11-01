#!/usr/bin/env python3
"""Compile a CellML 1.0/1.1 model to a Rust module implementing `solver::OdeSystem`.

    python3 science/tools/cellml_to_rust.py <model.cellml> <module_name> \\
        [--hints <model.hints.json>] --out science/crates/cellml-models/src/<module_name>.rs

If --hints is omitted, `<model>.hints.json` next to the model is used when it exists.
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from cellml import CellMLError, generate_file  # noqa: E402


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('cellml')
    ap.add_argument('module_name')
    ap.add_argument('--hints')
    ap.add_argument('--out', required=True)
    args = ap.parse_args(argv)
    try:
        generate_file(args.cellml, args.module_name, args.out, args.hints)
    except CellMLError as e:
        sys.stderr.write('error: %s\n' % e)
        return 1
    print('wrote %s' % args.out)
    return 0


if __name__ == '__main__':
    sys.exit(main())
