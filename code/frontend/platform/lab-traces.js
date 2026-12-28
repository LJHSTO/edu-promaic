// Generated from synthetic classroom traces via node scripts/lab-traces.js.
export default {
  "date": "2026-12-27",
  "cases": [
    {
      "name": "separate",
      "readings": [
        [
          1.5,
          1
        ],
        [
          2,
          1
        ]
      ],
      "calls": 0
    },
    {
      "name": "single",
      "readings": [
        [
          1,
          1.5
        ],
        [
          1,
          2
        ]
      ],
      "calls": 3,
      "ms": 2012.23,
      "model": "deepseek-flash",
      "history": [
        [
          "preview_experiment",
          "p0",
          [
            "preview_experiment",
            "keep_observing"
          ]
        ],
        [
          "preview_experiment",
          "p1",
          [
            "preview_experiment",
            "suggest_experiment",
            "keep_observing"
          ]
        ],
        [
          "suggest_experiment",
          "p1",
          [
            "suggest_experiment",
            "keep_observing"
          ]
        ]
      ],
      "result": [
        [
          [
            0.9,
            2
          ],
          [
            3.24,
            3.6
          ]
        ]
      ]
    },
    {
      "name": "bridge",
      "readings": [
        [
          1,
          1.5
        ],
        [
          1,
          0
        ]
      ],
      "calls": 3,
      "ms": 1803.13,
      "model": "deepseek-flash",
      "history": [
        [
          "preview_experiment",
          "p0",
          [
            "preview_experiment",
            "keep_observing"
          ]
        ],
        [
          "preview_experiment",
          "p2",
          [
            "preview_experiment",
            "suggest_experiment",
            "keep_observing"
          ]
        ],
        [
          "suggest_experiment",
          "p2",
          [
            "suggest_experiment",
            "keep_observing"
          ]
        ]
      ],
      "result": [
        [
          [
            1,
            -1
          ],
          [
            -2,
            -2
          ]
        ],
        [
          [
            2,
            -1
          ],
          [
            -8,
            -4
          ]
        ]
      ]
    },
    {
      "name": "new-rule",
      "readings": [
        [
          1,
          0.5
        ],
        [
          1.5,
          0.25
        ]
      ],
      "calls": 4,
      "ms": 1669.29,
      "model": "deepseek-flash",
      "history": [
        [
          "preview_experiment",
          "p2",
          [
            "preview_experiment",
            "keep_observing"
          ]
        ],
        [
          "preview_experiment",
          "p3",
          [
            "preview_experiment",
            "suggest_experiment",
            "keep_observing"
          ]
        ],
        [
          "suggest_experiment",
          "p3",
          [
            "suggest_experiment",
            "keep_observing"
          ]
        ]
      ],
      "result": [
        [
          [
            1.5,
            0.2
          ],
          [
            0.9,
            1.05
          ]
        ]
      ]
    }
  ]
};
