import os
import tempfile
import unittest

import helpers  # noqa: F401  (sets sys.path)

from cellml import generate_file

SCIENCE = os.path.dirname(helpers.TOOLS)
SRC = os.path.join(SCIENCE, 'reference', 'cellml', 'smith_chase_nokes_shaw_wake_2004.cellml')
COMMITTED = os.path.join(SCIENCE, 'crates', 'cellml-models', 'src', 'smith2004.rs')


class Smith2004GeneratedTests(unittest.TestCase):
    def test_committed_generated_file_is_up_to_date(self):
        with tempfile.TemporaryDirectory() as d:
            out = os.path.join(d, 'smith2004.rs')
            generate_file(SRC, 'smith2004', out)
            with open(out, 'rb') as f:
                fresh = f.read()
        with open(COMMITTED, 'rb') as f:
            committed = f.read()
        self.assertEqual(fresh, committed, 'run science/tools/generate_all.sh and commit the result')

    def test_generation_is_deterministic(self):
        with tempfile.TemporaryDirectory() as d:
            outs = []
            for i in range(2):
                p = os.path.join(d, 'm%d.rs' % i)
                generate_file(SRC, 'smith2004', p)
                with open(p, 'rb') as f:
                    outs.append(f.read())
        self.assertEqual(outs[0], outs[1])


if __name__ == '__main__':
    unittest.main()
