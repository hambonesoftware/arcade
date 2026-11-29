/* Burp Man campaign: authored scenarios and persistent unlock progression. */
(() => {
'use strict';
const levels = [
  {
    "title": "Trouble on Toot Street",
    "area": "Suburb",
    "goal": "Learn the ropes and defeat Officer No-Fun.",
    "theme": "suburb",
    "sodas": 1,
    "hits": 3,
    "kind": "any",
    "boss": 3,
    "finish": [
      0,
      -19
    ],
    "route": [
      [
        0,
        7.5
      ]
    ],
    "props": [],
    "sky": 9558514,
    "grass": 10275166,
    "road": 6846339,
    "shops": [
      "FIZZ MART",
      "BURGER BUNKER",
      "COMIC CAVE",
      "NO-FUN BANK"
    ]
  },
  {
    "title": "Market Mayhem",
    "area": "Farmers market",
    "goal": "Refuel and scatter the market's delivery crates.",
    "theme": "market",
    "sodas": 2,
    "hits": 5,
    "kind": "box",
    "boss": 0,
    "finish": [
      5,
      -23
    ],
    "route": [
      [
        0,
        7.5
      ],
      [
        -2,
        2
      ],
      [
        3,
        -6
      ]
    ],
    "props": [
      [
        -2,
        4
      ],
      [
        2,
        3
      ],
      [
        -3,
        -1
      ],
      [
        3,
        -5
      ],
      [
        -2,
        -9
      ],
      [
        2,
        -14
      ],
      [
        4,
        -20
      ]
    ],
    "sky": 16767669,
    "grass": 11913079,
    "road": 10259320,
    "shops": [
      "FRESH PRODUCE",
      "FIZZ STAND",
      "BAKERY",
      "MARKET HALL"
    ]
  },
  {
    "title": "Playground Panic",
    "area": "School playground",
    "goal": "Clear the playground cones and reach the school gate.",
    "theme": "school",
    "sodas": 2,
    "hits": 6,
    "kind": "cone",
    "boss": 0,
    "finish": [
      -5,
      -27
    ],
    "route": [
      [
        0,
        7.5
      ],
      [
        4,
        1
      ],
      [
        -4,
        -9
      ]
    ],
    "props": [
      [
        2,
        4
      ],
      [
        4,
        0
      ],
      [
        -2,
        -3
      ],
      [
        -4,
        -7
      ],
      [
        0,
        -11
      ],
      [
        3,
        -16
      ],
      [
        -3,
        -21
      ],
      [
        4,
        -24
      ]
    ],
    "sky": 9226741,
    "grass": 9160053,
    "road": 7703195,
    "shops": [
      "SCHOOL OFFICE",
      "GYMNASIUM",
      "ART CLUB",
      "LIBRARY"
    ]
  },
  {
    "title": "Park Patrol",
    "area": "City park",
    "goal": "Collect three Fizz cans and surprise the park visitors.",
    "theme": "park",
    "sodas": 3,
    "hits": 4,
    "kind": "npc",
    "boss": 0,
    "finish": [
      4,
      -29
    ],
    "route": [
      [
        0,
        7.5
      ],
      [
        -4,
        0
      ],
      [
        4,
        -10
      ],
      [
        0,
        -20
      ]
    ],
    "props": [],
    "sky": 11132657,
    "grass": 7715705,
    "road": 12235677,
    "shops": [
      "PARK CAFE",
      "GARDEN CLUB",
      "BOAT RENTAL",
      "PARK OFFICE"
    ]
  },
  {
    "title": "Construction Disruption",
    "area": "Roadworks",
    "goal": "Clear the work zone, then face the foreman.",
    "theme": "worksite",
    "sodas": 2,
    "hits": 7,
    "kind": "prop",
    "boss": 3,
    "finish": [
      0,
      -25
    ],
    "route": [
      [
        0,
        7.5
      ],
      [
        4,
        -2
      ],
      [
        -4,
        -12
      ]
    ],
    "props": [
      [
        -3,
        4
      ],
      [
        3,
        1
      ],
      [
        -4,
        -4
      ],
      [
        4,
        -7
      ],
      [
        -2,
        -12
      ],
      [
        3,
        -15
      ],
      [
        -4,
        -20
      ],
      [
        4,
        -23
      ]
    ],
    "sky": 16042382,
    "grass": 12103299,
    "road": 8485746,
    "shops": [
      "TOOL DEPOT",
      "WORKS OFFICE",
      "HARD HATS",
      "SUPPLY YARD"
    ]
  },
  {
    "title": "Boardwalk Blowout",
    "area": "Seaside boardwalk",
    "goal": "Collect three drinks and knock over the boardwalk bins.",
    "theme": "boardwalk",
    "sodas": 3,
    "hits": 7,
    "kind": "trash",
    "boss": 0,
    "finish": [
      -5,
      -30
    ],
    "route": [
      [
        0,
        7.5
      ],
      [
        3,
        -2
      ],
      [
        -3,
        -12
      ],
      [
        4,
        -22
      ]
    ],
    "props": [
      [
        -2,
        4
      ],
      [
        3,
        1
      ],
      [
        -4,
        -4
      ],
      [
        4,
        -8
      ],
      [
        -2,
        -13
      ],
      [
        3,
        -18
      ],
      [
        -4,
        -24
      ],
      [
        4,
        -27
      ]
    ],
    "sky": 7786472,
    "grass": 14995099,
    "road": 11832679,
    "shops": [
      "ICE CREAM",
      "SURF SHOP",
      "FISH & CHIPS",
      "PIER ARCADE"
    ]
  },
  {
    "title": "Mall Meltdown",
    "area": "Outdoor shopping plaza",
    "goal": "Send delivery boxes tumbling across the shopping district.",
    "theme": "mall",
    "sodas": 3,
    "hits": 9,
    "kind": "box",
    "boss": 0,
    "finish": [
      5,
      -30
    ],
    "route": [
      [
        0,
        7.5
      ],
      [
        -4,
        1
      ],
      [
        4,
        -8
      ],
      [
        -3,
        -19
      ]
    ],
    "props": [
      [
        -2,
        4
      ],
      [
        2,
        3
      ],
      [
        -4,
        0
      ],
      [
        4,
        -4
      ],
      [
        -3,
        -7
      ],
      [
        3,
        -11
      ],
      [
        -4,
        -15
      ],
      [
        4,
        -19
      ],
      [
        -3,
        -23
      ],
      [
        3,
        -27
      ]
    ],
    "sky": 12834288,
    "grass": 11122854,
    "road": 9212574,
    "shops": [
      "MEGA FIZZ",
      "TOY WORLD",
      "FOOD COURT",
      "MEGAMALL"
    ]
  },
  {
    "title": "Stadium Stink-Off",
    "area": "Sports district",
    "goal": "Scatter the crowd-control props and defeat the referee.",
    "theme": "stadium",
    "sodas": 3,
    "hits": 10,
    "kind": "prop",
    "boss": 4,
    "finish": [
      0,
      -26
    ],
    "route": [
      [
        0,
        7.5
      ],
      [
        -3,
        1
      ],
      [
        3,
        -9
      ],
      [
        0,
        -21
      ]
    ],
    "props": [
      [
        -3,
        4
      ],
      [
        3,
        3
      ],
      [
        -4,
        -1
      ],
      [
        4,
        -5
      ],
      [
        -3,
        -9
      ],
      [
        3,
        -13
      ],
      [
        -4,
        -17
      ],
      [
        4,
        -21
      ],
      [
        -3,
        -25
      ],
      [
        3,
        -29
      ]
    ],
    "sky": 10274537,
    "grass": 7253874,
    "road": 6913423,
    "shops": [
      "TICKET OFFICE",
      "TEAM SHOP",
      "SNACK BAR",
      "STADIUM"
    ]
  },
  {
    "title": "Midnight Fizz",
    "area": "Neon downtown",
    "goal": "Hunt down four Fizz cans and scatter twelve street props.",
    "theme": "night",
    "sodas": 4,
    "hits": 12,
    "kind": "prop",
    "boss": 0,
    "finish": [
      -5,
      -30
    ],
    "route": [
      [
        0,
        7.5
      ],
      [
        4,
        1
      ],
      [
        -4,
        -7
      ],
      [
        4,
        -16
      ],
      [
        -4,
        -25
      ]
    ],
    "props": [
      [
        -3,
        4
      ],
      [
        3,
        3
      ],
      [
        -4,
        0
      ],
      [
        4,
        -3
      ],
      [
        -3,
        -6
      ],
      [
        3,
        -9
      ],
      [
        -4,
        -12
      ],
      [
        4,
        -15
      ],
      [
        -3,
        -18
      ],
      [
        3,
        -21
      ],
      [
        -4,
        -24
      ],
      [
        4,
        -27
      ]
    ],
    "sky": 4343668,
    "grass": 5533039,
    "road": 4476261,
    "shops": [
      "NEON FIZZ",
      "NIGHT DINER",
      "RADIO CITY",
      "LATE SHOW"
    ]
  },
  {
    "title": "The Final Belch",
    "area": "No-Fun headquarters",
    "goal": "Master every burp skill and defeat the final anti-fizz commander.",
    "theme": "final",
    "sodas": 4,
    "hits": 14,
    "kind": "any",
    "boss": 5,
    "finish": [
      0,
      -28
    ],
    "route": [
      [
        0,
        7.5
      ],
      [
        -4,
        0
      ],
      [
        4,
        -8
      ],
      [
        -4,
        -16
      ],
      [
        4,
        -25
      ]
    ],
    "props": [
      [
        -3,
        4
      ],
      [
        3,
        3
      ],
      [
        -4,
        0
      ],
      [
        4,
        -3
      ],
      [
        -3,
        -6
      ],
      [
        3,
        -9
      ],
      [
        -4,
        -12
      ],
      [
        4,
        -15
      ],
      [
        -3,
        -18
      ],
      [
        3,
        -21
      ],
      [
        -4,
        -24
      ],
      [
        4,
        -27
      ]
    ],
    "sky": 13747433,
    "grass": 10266031,
    "road": 5859453,
    "shops": [
      "FIZZ LOCKUP",
      "RESEARCH LAB",
      "SECURITY",
      "NO-FUN HQ"
    ]
  }
];
const key='hambone-burpman-campaign-v1';
function normalize(raw){const completed={};for(let i=1;i<=levels.length;i++){const value=raw?.completed?.[i];if(value && Number.isFinite(value.score)&&value.score>=0)completed[i]={score:Math.floor(value.score)};}let unlocked=1;while(unlocked<levels.length&&completed[unlocked])unlocked++;return {completed,unlocked};}
function load(storage){try{return normalize(JSON.parse(storage.getItem(key)||'{}'));}catch{return normalize({});}}
function finish(progress,level,score,storage){const p=normalize(progress);if(!Number.isInteger(level)||level<1||level>p.unlocked||!Number.isFinite(score)||score<0)return p;p.completed[level]={score:Math.max(p.completed[level]?.score||0,Math.floor(score))};const next=normalize(p);try{storage.setItem(key,JSON.stringify(next));}catch{}return next;}
function choose(value,progress){const n=Number(value);return Number.isInteger(n)&&n>=1&&n<=normalize(progress).unlocked?n:1;}
globalThis.BurpCampaign=Object.freeze({levels,key,normalize,load,finish,choose});
})();
