import os
import tempfile
import unittest

import helpers  # noqa: F401  (sets sys.path)

from cellml import generate_file

SCIENCE = os.path.dirname(helpers.TOOLS)
SRC = os.path.join(SCIENCE, 'reference', 'cellml', 'ohara_rudy_2011_endo.cellml')
COMMITTED = os.path.join(SCIENCE, 'crates', 'cellml-models', 'src', 'ohara_rudy_2011.rs')


class OharaRudy2011GeneratedTests(unittest.TestCase):
    def test_committed_generated_file_is_up_to_date(self):
        with tempfile.TemporaryDirectory() as d:
            out = os.path.join(d, 'ohara_rudy_2011.rs')
            generate_file(SRC, 'ohara_rudy_2011', out)
            with open(out, 'rb') as f:
                fresh = f.read()
        with open(COMMITTED, 'rb') as f:
            committed = f.read()
        self.assertEqual(fresh, committed, 'run science/tools/generate_all.sh and commit the result')

    def test_no_implicit_equations(self):
        with open(COMMITTED) as f:
            text = f.read()
        self.assertNotIn('bisect', text.lower())
        self.assertNotIn('newton', text.lower().replace('a failed implicit', ''))


if __name__ == '__main__':
    unittest.main()
