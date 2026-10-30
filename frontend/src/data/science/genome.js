// Real genome data for the /science DNA levels, fetched from the Ensembl REST API
// (GRCh38): chromosome G-bands, gene coordinates, and the first 60 coding bases
// of each gene's canonical transcript. Regenerate rather than hand-edit.

const genome = {
  "assembly": "GRCh38",
  "chromosomes": {
    "21": {
      "length": 46709983,
      "bands": [
        [
          "p13",
          1,
          3100000,
          "gvar"
        ],
        [
          "p12",
          3100001,
          7000000,
          "stalk"
        ],
        [
          "p11.2",
          7000001,
          10900000,
          "gvar"
        ],
        [
          "p11.1",
          10900001,
          12000000,
          "acen"
        ],
        [
          "q11.1",
          12000001,
          13000000,
          "acen"
        ],
        [
          "q11.2",
          13000001,
          15000000,
          "gneg"
        ],
        [
          "q21.1",
          15000001,
          22600000,
          "gpos100"
        ],
        [
          "q21.2",
          22600001,
          25500000,
          "gneg"
        ],
        [
          "q21.3",
          25500001,
          30200000,
          "gpos75"
        ],
        [
          "q22.11",
          30200001,
          34400000,
          "gneg"
        ],
        [
          "q22.12",
          34400001,
          36400000,
          "gpos50"
        ],
        [
          "q22.13",
          36400001,
          38300000,
          "gneg"
        ],
        [
          "q22.2",
          38300001,
          41200000,
          "gpos50"
        ],
        [
          "q22.3",
          41200001,
          46709983,
          "gneg"
        ]
      ]
    },
    "17": {
      "length": 83257441,
      "bands": [
        [
          "p13.3",
          1,
          3400000,
          "gneg"
        ],
        [
          "p13.2",
          3400001,
          6500000,
          "gpos50"
        ],
        [
          "p13.1",
          6500001,
          10800000,
          "gneg"
        ],
        [
          "p12",
          10800001,
          16100000,
          "gpos75"
        ],
        [
          "p11.2",
          16100001,
          22700000,
          "gneg"
        ],
        [
          "p11.1",
          22700001,
          25100000,
          "acen"
        ],
        [
          "q11.1",
          25100001,
          27400000,
          "acen"
        ],
        [
          "q11.2",
          27400001,
          33500000,
          "gneg"
        ],
        [
          "q12",
          33500001,
          39800000,
          "gpos50"
        ],
        [
          "q21.1",
          39800001,
          40200000,
          "gneg"
        ],
        [
          "q21.2",
          40200001,
          42800000,
          "gpos25"
        ],
        [
          "q21.31",
          42800001,
          46800000,
          "gneg"
        ],
        [
          "q21.32",
          46800001,
          49300000,
          "gpos25"
        ],
        [
          "q21.33",
          49300001,
          52100000,
          "gneg"
        ],
        [
          "q22",
          52100001,
          59500000,
          "gpos75"
        ],
        [
          "q23.1",
          59500001,
          60200000,
          "gneg"
        ],
        [
          "q23.2",
          60200001,
          63100000,
          "gpos75"
        ],
        [
          "q23.3",
          63100001,
          64600000,
          "gneg"
        ],
        [
          "q24.1",
          64600001,
          66200000,
          "gpos50"
        ],
        [
          "q24.2",
          66200001,
          69100000,
          "gneg"
        ],
        [
          "q24.3",
          69100001,
          72900000,
          "gpos75"
        ],
        [
          "q25.1",
          72900001,
          76800000,
          "gneg"
        ],
        [
          "q25.2",
          76800001,
          77200000,
          "gpos25"
        ],
        [
          "q25.3",
          77200001,
          83257441,
          "gneg"
        ]
      ]
    }
  },
  "genes": {
    "APP": {
      "name": "Amyloid precursor protein",
      "ensembl": "ENSG00000142192",
      "transcript": "ENST00000346798",
      "chromosome": "21",
      "start": 25880535,
      "end": 26171128,
      "strand": -1,
      "cdsStart": "ATGCTGCCCGGTTTGGCACTGCTCCTGCTGGCCGCCTGGACGGCTCGGGCGCTGGAGGTA",
      "proteinStart": "MLPGLALLLLAAWTARALEV",
      "proteinLength": 770,
      "concept": "amyloid-beta"
    },
    "MAPT": {
      "name": "Microtubule-associated protein tau",
      "ensembl": "ENSG00000186868",
      "transcript": "ENST00000262410",
      "chromosome": "17",
      "start": 45894278,
      "end": 46028334,
      "strand": 1,
      "cdsStart": "ATGGCTGAGCCCCGCCAGGAGTTCGAAGTGATGGAAGATCACGCTGGGACGTACGGGTTG",
      "proteinStart": "MAEPRQEFEVMEDHAGTYGL",
      "proteinLength": 833,
      "concept": "tau"
    }
  }
};

export default genome;
