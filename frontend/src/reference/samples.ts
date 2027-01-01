// Generated from a real /api/extract run over data/Scene-XX plus the operator
// answer key (data/START-HERE.txt, data/ANSWERS.txt, data/README.txt). Each scene
// is stored in its final reviewed state; the verdict is still solved live.
import type { CalMode, CaseData } from '@/reference/model'
import { clone } from '@/reference/model'

type Status = 'VERIFIED' | 'MISROUTED' | 'INCONSISTENT' | 'INCONCLUSIVE'
type SampleBase = Omit<CaseData, 'images' | 'extractionMode' | 'reviewNotes'>

interface SampleSeed {
  id: string
  number: string
  title: string
  story: string
  status: Status
  counts: string
  start: CalMode
  witness: boolean
  files: Record<string, string>
  base: SampleBase
}

export interface SampleScene extends Omit<SampleSeed, 'files'> {
  images: Record<string, string>
}

// The stills stay in one place (repo-root data/); Vite serves them as URLs.
const STILLS = import.meta.glob('../../../data/Scene-*/**/*.jpg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

const SEEDS: SampleSeed[] = [
  {
    "id": "Scene-01",
    "number": "01",
    "title": "Ambiguous handoff",
    "story": "Two cases, two vans, North needs the projector. Baseline clock window only.",
    "status": "INCONCLUSIVE",
    "counts": "4/2",
    "start": "none",
    "witness": false,
    "files": {
      "E01": "A1.jpg",
      "E02": "A2.jpg",
      "E03": "B1.jpg",
      "E04": "B2.jpg"
    },
    "base": {
      "departures": [
        {
          "id": "E01",
          "time": "16:02:10",
          "marking": "circle",
          "item": "projector"
        },
        {
          "id": "E02",
          "time": "16:02:14",
          "marking": "stripes",
          "item": "mixer"
        }
      ],
      "arrivals": [
        {
          "id": "E03",
          "time": "16:02:23",
          "destination": "north",
          "marking": null
        },
        {
          "id": "E04",
          "time": "16:02:26",
          "destination": "south",
          "marking": null
        }
      ],
      "target": {
        "destination": "north",
        "requiredItem": "projector"
      },
      "travel": {
        "id": "E05",
        "min": 4,
        "max": 11
      },
      "clock": {
        "id": "E06",
        "offsets": [
          5,
          6,
          7
        ]
      },
      "witness": null,
      "blur": {
        "id": "E08",
        "offsets": []
      },
      "exact": {
        "id": "E08",
        "offsets": []
      }
    }
  },
  {
    "id": "Scene-02",
    "number": "02",
    "title": "West dock",
    "story": "West needs the projector. Departures four seconds apart.",
    "status": "VERIFIED",
    "counts": "3/1",
    "start": "none",
    "witness": false,
    "files": {
      "E01": "A1.jpg",
      "E02": "A2.jpg",
      "E03": "B1.jpg",
      "E04": "B2.jpg"
    },
    "base": {
      "departures": [
        {
          "id": "E01",
          "time": "09:15:20",
          "marking": "triangle",
          "item": "projector"
        },
        {
          "id": "E02",
          "time": "09:15:24",
          "marking": "square",
          "item": "mixer"
        }
      ],
      "arrivals": [
        {
          "id": "E03",
          "time": "09:15:32",
          "destination": "west",
          "marking": null
        },
        {
          "id": "E04",
          "time": "09:15:36",
          "destination": "east",
          "marking": null
        }
      ],
      "target": {
        "destination": "west",
        "requiredItem": "projector"
      },
      "travel": {
        "id": "E05",
        "min": 4,
        "max": 11
      },
      "clock": {
        "id": "E06",
        "offsets": [
          5,
          6,
          7
        ]
      },
      "witness": null,
      "blur": {
        "id": "E08",
        "offsets": []
      },
      "exact": {
        "id": "E08",
        "offsets": []
      }
    }
  },
  {
    "id": "Scene-03",
    "number": "03",
    "title": "Minute rollover",
    "story": "East needs the projector. The minute changes between the two cameras.",
    "status": "MISROUTED",
    "counts": "3/1",
    "start": "none",
    "witness": false,
    "files": {
      "E01": "A1.jpg",
      "E02": "A2.jpg",
      "E03": "B1.jpg",
      "E04": "B2.jpg"
    },
    "base": {
      "departures": [
        {
          "id": "E01",
          "time": "12:10:50",
          "marking": "star",
          "item": "mixer"
        },
        {
          "id": "E02",
          "time": "12:10:54",
          "marking": "triangle",
          "item": "projector"
        }
      ],
      "arrivals": [
        {
          "id": "E03",
          "time": "12:11:02",
          "destination": "east",
          "marking": null
        },
        {
          "id": "E04",
          "time": "12:11:06",
          "destination": "west",
          "marking": null
        }
      ],
      "target": {
        "destination": "east",
        "requiredItem": "projector"
      },
      "travel": {
        "id": "E05",
        "min": 4,
        "max": 11
      },
      "clock": {
        "id": "E06",
        "offsets": [
          5,
          6,
          7
        ]
      },
      "witness": null,
      "blur": {
        "id": "E08",
        "offsets": []
      },
      "exact": {
        "id": "E08",
        "offsets": []
      }
    }
  },
  {
    "id": "Scene-04",
    "number": "04",
    "title": "Night shift",
    "story": "Night shift with a volunteer statement and a paired flash calibration.",
    "status": "VERIFIED",
    "counts": "1/1",
    "start": "exact",
    "witness": true,
    "files": {
      "E01": "A1.jpg",
      "E02": "A2.jpg",
      "E03": "B1.jpg",
      "E04": "B2.jpg",
      "E08": "calibration/flashA.jpg",
      "E09": "calibration/flashB.jpg"
    },
    "base": {
      "departures": [
        {
          "id": "E01",
          "time": "20:40:10",
          "marking": "star",
          "item": "projector"
        },
        {
          "id": "E02",
          "time": "20:40:14",
          "marking": "square",
          "item": "mixer"
        }
      ],
      "arrivals": [
        {
          "id": "E03",
          "time": "20:40:23",
          "destination": "north",
          "marking": null
        },
        {
          "id": "E04",
          "time": "20:40:26",
          "destination": "south",
          "marking": null
        }
      ],
      "target": {
        "destination": "north",
        "requiredItem": "projector"
      },
      "travel": {
        "id": "E05",
        "min": 4,
        "max": 11
      },
      "clock": {
        "id": "E06",
        "offsets": [
          5,
          6,
          7
        ]
      },
      "witness": {
        "id": "E07",
        "text": "I think the square went north.",
        "marking": "square",
        "destination": "north"
      },
      "blur": {
        "id": "E08",
        "offsets": []
      },
      "exact": {
        "id": "E08",
        "offsets": [
          7
        ],
        "timeA": "20:41:00",
        "timeB": "20:41:07"
      }
    }
  },
  {
    "id": "Scene-05",
    "number": "05",
    "title": "Blurred seconds",
    "story": "B1 clock seconds are blurred; the dispatch log supplies the time.",
    "status": "VERIFIED",
    "counts": "3/1",
    "start": "none",
    "witness": false,
    "files": {
      "E01": "A1.jpg",
      "E02": "A2.jpg",
      "E03": "B1.jpg",
      "E04": "B2.jpg"
    },
    "base": {
      "departures": [
        {
          "id": "E01",
          "time": "11:05:10",
          "marking": "circle",
          "item": "projector"
        },
        {
          "id": "E02",
          "time": "11:05:14",
          "marking": "stripes",
          "item": "mixer"
        }
      ],
      "arrivals": [
        {
          "id": "E03",
          "time": "11:05:22",
          "destination": "north",
          "marking": null
        },
        {
          "id": "E04",
          "time": "11:05:26",
          "destination": "south",
          "marking": null
        }
      ],
      "target": {
        "destination": "north",
        "requiredItem": "projector"
      },
      "travel": {
        "id": "E05",
        "min": 4,
        "max": 11
      },
      "clock": {
        "id": "E06",
        "offsets": [
          5,
          6,
          7
        ]
      },
      "witness": null,
      "blur": {
        "id": "E08",
        "offsets": []
      },
      "exact": {
        "id": "E08",
        "offsets": []
      }
    }
  },
  {
    "id": "Scene-06",
    "number": "06",
    "title": "Motion blur",
    "story": "A2 sticker is motion-blurred; the inventory clerk supplies the marking.",
    "status": "VERIFIED",
    "counts": "3/1",
    "start": "none",
    "witness": false,
    "files": {
      "E01": "A1.jpg",
      "E02": "A2.jpg",
      "E03": "B1.jpg",
      "E04": "B2.jpg"
    },
    "base": {
      "departures": [
        {
          "id": "E01",
          "time": "15:24:11",
          "marking": "triangle",
          "item": "projector"
        },
        {
          "id": "E02",
          "time": "15:24:15",
          "marking": "square",
          "item": "mixer"
        }
      ],
      "arrivals": [
        {
          "id": "E03",
          "time": "15:24:23",
          "destination": "north",
          "marking": null
        },
        {
          "id": "E04",
          "time": "15:24:27",
          "destination": "south",
          "marking": null
        }
      ],
      "target": {
        "destination": "north",
        "requiredItem": "projector"
      },
      "travel": {
        "id": "E05",
        "min": 4,
        "max": 11
      },
      "clock": {
        "id": "E06",
        "offsets": [
          5,
          6,
          7
        ]
      },
      "witness": null,
      "blur": {
        "id": "E08",
        "offsets": []
      },
      "exact": {
        "id": "E08",
        "offsets": []
      }
    }
  },
  {
    "id": "Scene-07",
    "number": "07",
    "title": "Rain on the lens",
    "story": "Rain on the lens hides the B1 sign; the bay log supplies the destination.",
    "status": "INCONCLUSIVE",
    "counts": "4/2",
    "start": "none",
    "witness": false,
    "files": {
      "E01": "A1.jpg",
      "E02": "A2.jpg",
      "E03": "B1.jpg",
      "E04": "B2.jpg"
    },
    "base": {
      "departures": [
        {
          "id": "E01",
          "time": "18:10:30",
          "marking": "circle",
          "item": "projector"
        },
        {
          "id": "E02",
          "time": "18:10:34",
          "marking": "stripes",
          "item": "mixer"
        }
      ],
      "arrivals": [
        {
          "id": "E03",
          "time": "18:10:43",
          "destination": "north",
          "marking": null
        },
        {
          "id": "E04",
          "time": "18:10:46",
          "destination": "south",
          "marking": null
        }
      ],
      "target": {
        "destination": "north",
        "requiredItem": "projector"
      },
      "travel": {
        "id": "E05",
        "min": 4,
        "max": 11
      },
      "clock": {
        "id": "E06",
        "offsets": [
          5,
          6,
          7
        ]
      },
      "witness": null,
      "blur": {
        "id": "E08",
        "offsets": []
      },
      "exact": {
        "id": "E08",
        "offsets": []
      }
    }
  },
  {
    "id": "Scene-08",
    "number": "08",
    "title": "Hour rollover",
    "story": "East needs the projector. The clock crosses an hour between cameras.",
    "status": "MISROUTED",
    "counts": "3/1",
    "start": "none",
    "witness": false,
    "files": {
      "E01": "A1.jpg",
      "E02": "A2.jpg",
      "E03": "B1.jpg",
      "E04": "B2.jpg"
    },
    "base": {
      "departures": [
        {
          "id": "E01",
          "time": "12:59:52",
          "marking": "star",
          "item": "mixer"
        },
        {
          "id": "E02",
          "time": "12:59:56",
          "marking": "triangle",
          "item": "projector"
        }
      ],
      "arrivals": [
        {
          "id": "E03",
          "time": "13:00:04",
          "destination": "east",
          "marking": null
        },
        {
          "id": "E04",
          "time": "13:00:08",
          "destination": "west",
          "marking": null
        }
      ],
      "target": {
        "destination": "east",
        "requiredItem": "projector"
      },
      "travel": {
        "id": "E05",
        "min": 4,
        "max": 11
      },
      "clock": {
        "id": "E06",
        "offsets": [
          5,
          6,
          7
        ]
      },
      "witness": null,
      "blur": {
        "id": "E08",
        "offsets": []
      },
      "exact": {
        "id": "E08",
        "offsets": []
      }
    }
  },
  {
    "id": "Scene-09",
    "number": "09",
    "title": "Early arrival",
    "story": "West receives a case very soon after the first departure.",
    "status": "INCONSISTENT",
    "counts": "0/0",
    "start": "none",
    "witness": false,
    "files": {
      "E01": "A1.jpg",
      "E02": "A2.jpg",
      "E03": "B1.jpg",
      "E04": "B2.jpg"
    },
    "base": {
      "departures": [
        {
          "id": "E01",
          "time": "09:30:10",
          "marking": "triangle",
          "item": "projector"
        },
        {
          "id": "E02",
          "time": "09:30:14",
          "marking": "square",
          "item": "mixer"
        }
      ],
      "arrivals": [
        {
          "id": "E03",
          "time": "09:30:18",
          "destination": "west",
          "marking": null
        },
        {
          "id": "E04",
          "time": "09:30:27",
          "destination": "east",
          "marking": null
        }
      ],
      "target": {
        "destination": "west",
        "requiredItem": "projector"
      },
      "travel": {
        "id": "E05",
        "min": 4,
        "max": 11
      },
      "clock": {
        "id": "E06",
        "offsets": [
          5,
          6,
          7
        ]
      },
      "witness": null,
      "blur": {
        "id": "E08",
        "offsets": []
      },
      "exact": {
        "id": "E08",
        "offsets": []
      }
    }
  },
  {
    "id": "Scene-10",
    "number": "10",
    "title": "Close departures",
    "story": "Departures two seconds apart, arrivals one second apart.",
    "status": "INCONCLUSIVE",
    "counts": "6/2",
    "start": "none",
    "witness": false,
    "files": {
      "E01": "A1.jpg",
      "E02": "A2.jpg",
      "E03": "B1.jpg",
      "E04": "B2.jpg"
    },
    "base": {
      "departures": [
        {
          "id": "E01",
          "time": "22:01:10",
          "marking": "star",
          "item": "projector"
        },
        {
          "id": "E02",
          "time": "22:01:12",
          "marking": "square",
          "item": "mixer"
        }
      ],
      "arrivals": [
        {
          "id": "E03",
          "time": "22:01:23",
          "destination": "north",
          "marking": null
        },
        {
          "id": "E04",
          "time": "22:01:24",
          "destination": "south",
          "marking": null
        }
      ],
      "target": {
        "destination": "north",
        "requiredItem": "projector"
      },
      "travel": {
        "id": "E05",
        "min": 4,
        "max": 11
      },
      "clock": {
        "id": "E06",
        "offsets": [
          5,
          6,
          7
        ]
      },
      "witness": null,
      "blur": {
        "id": "E08",
        "offsets": []
      },
      "exact": {
        "id": "E08",
        "offsets": []
      }
    }
  },
  {
    "id": "Scene-11",
    "number": "11",
    "title": "Reverse chronology",
    "story": "Stills arrive in reverse chronological order.",
    "status": "VERIFIED",
    "counts": "3/1",
    "start": "none",
    "witness": false,
    "files": {
      "E01": "A1.jpg",
      "E02": "A2.jpg",
      "E03": "B1.jpg",
      "E04": "B2.jpg"
    },
    "base": {
      "departures": [
        {
          "id": "E01",
          "time": "13:32:14",
          "marking": "circle",
          "item": "projector"
        },
        {
          "id": "E02",
          "time": "13:32:10",
          "marking": "stripes",
          "item": "mixer"
        }
      ],
      "arrivals": [
        {
          "id": "E03",
          "time": "13:32:26",
          "destination": "north",
          "marking": null
        },
        {
          "id": "E04",
          "time": "13:32:22",
          "destination": "south",
          "marking": null
        }
      ],
      "target": {
        "destination": "north",
        "requiredItem": "projector"
      },
      "travel": {
        "id": "E05",
        "min": 4,
        "max": 11
      },
      "clock": {
        "id": "E06",
        "offsets": [
          5,
          6,
          7
        ]
      },
      "witness": null,
      "blur": {
        "id": "E08",
        "offsets": []
      },
      "exact": {
        "id": "E08",
        "offsets": []
      }
    }
  },
  {
    "id": "Scene-12",
    "number": "12",
    "title": "Blurred flash",
    "story": "Flash B is blurred; an independent clock check gives a range.",
    "status": "VERIFIED",
    "counts": "2/1",
    "start": "blur",
    "witness": false,
    "files": {
      "E01": "A1.jpg",
      "E02": "A2.jpg",
      "E03": "B1.jpg",
      "E04": "B2.jpg",
      "E08": "calibration/flashA.jpg",
      "E09": "calibration/flashB.jpg"
    },
    "base": {
      "departures": [
        {
          "id": "E01",
          "time": "14:25:20",
          "marking": "star",
          "item": "projector"
        },
        {
          "id": "E02",
          "time": "14:25:24",
          "marking": "triangle",
          "item": "mixer"
        }
      ],
      "arrivals": [
        {
          "id": "E03",
          "time": "14:25:33",
          "destination": "east",
          "marking": null
        },
        {
          "id": "E04",
          "time": "14:25:36",
          "destination": "west",
          "marking": null
        }
      ],
      "target": {
        "destination": "east",
        "requiredItem": "projector"
      },
      "travel": {
        "id": "E05",
        "min": 4,
        "max": 11
      },
      "clock": {
        "id": "E06",
        "offsets": [
          5,
          6,
          7
        ]
      },
      "witness": null,
      "blur": {
        "id": "E08",
        "offsets": [
          6,
          7
        ]
      },
      "exact": {
        "id": "E08",
        "offsets": []
      }
    }
  },
  {
    "id": "Scene-13",
    "number": "13",
    "title": "Exact flash",
    "story": "A clean exact flash pair calibrates the dock clock.",
    "status": "INCONCLUSIVE",
    "counts": "2/2",
    "start": "exact",
    "witness": false,
    "files": {
      "E01": "A1.jpg",
      "E02": "A2.jpg",
      "E03": "B1.jpg",
      "E04": "B2.jpg",
      "E08": "calibration/flashA.jpg",
      "E09": "calibration/flashB.jpg"
    },
    "base": {
      "departures": [
        {
          "id": "E01",
          "time": "10:44:10",
          "marking": "triangle",
          "item": "projector"
        },
        {
          "id": "E02",
          "time": "10:44:14",
          "marking": "square",
          "item": "mixer"
        }
      ],
      "arrivals": [
        {
          "id": "E03",
          "time": "10:44:23",
          "destination": "west",
          "marking": null
        },
        {
          "id": "E04",
          "time": "10:44:26",
          "destination": "east",
          "marking": null
        }
      ],
      "target": {
        "destination": "west",
        "requiredItem": "projector"
      },
      "travel": {
        "id": "E05",
        "min": 4,
        "max": 11
      },
      "clock": {
        "id": "E06",
        "offsets": [
          5,
          6,
          7
        ]
      },
      "witness": null,
      "blur": {
        "id": "E08",
        "offsets": []
      },
      "exact": {
        "id": "E08",
        "offsets": [
          5
        ],
        "timeA": "10:45:00",
        "timeB": "10:45:05"
      }
    }
  }
]

export const SAMPLE_SCENES: SampleScene[] = SEEDS.map(({ files, ...seed }) => ({
  ...seed,
  images: Object.fromEntries(
    Object.entries(files).map(([id, file]) => [
      id,
      STILLS[`../../../data/${seed.id}/${file}`] ?? '',
    ]),
  ),
}))

export function sampleCase(scene: SampleScene): CaseData {
  return {
    ...clone(scene.base),
    images: { ...scene.images },
    extractionMode: 'sample',
    reviewNotes: {},
  }
}
