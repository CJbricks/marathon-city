// Editable rules for Marathon City.
// The simulator in simulate.js reads only this object, so changing a number
// here changes the city. The prototype's rules.js is the source of these
// values; this file is the copy the app actually runs.
//
// asOfDate is the fixture date used by the golden test. A live replay passes
// today's date instead, so a finished quiet week can still earn a park.
//
// cities.Austin, cities.Tokyo, cities.Flagstaff, and cities.Boston are the
// numbers Denver does not share. The simulator reads a block only when the
// save's city is that name. Austin's three landmarks stay Austin's. Tokyo
// adds the Skytree at the same 500-mile line the library uses, and nothing
// else. Flagstaff adds Heritage Square at 250 lifetime miles and the Walkup
// Skydome at 500. Boston adds the Boylston Street finish at 250 and Fenway
// Park at 500, the same two lines. The shared slots (the house, the statue,
// the hall, the meeting house, the Old State House) are not copied into
// that block. The drawings live in themes/austin.js, themes/tokyo.js,
// themes/flagstaff.js, and themes/boston.js.

const rules = {
  asOfDate: "2026-10-29",

  // Activity type names as they appear in Strava and in activities.txt.
  // Trail runs share the run kind, so their miles build stories, parks,
  // and the same milestones as a road run. Strava sends sport_type
  // "TrailRun"; a hand-written log may say "Trail Run".
  // Ride names are Strava sport_type values. A gravel ride and a virtual
  // ride count toward the same year-to-date stadium ladder as a road ride.
  types: {
    run: ["Run", "TrailRun", "Trail Run"],
    ride: ["Ride", "GravelRide", "MountainBikeRide", "EBikeRide", "VirtualRide"],
    walk: ["Walk"],
    weights: ["WeightTraining", "Weight Training", "Workout"],
  },

  map: {
    blocks: 7,
    blockLots: 2,
    coreLots: 16,
    innerLots: 44,
    reserveRingsForBuildings: ["core"],
    landmarkFrontBias: 8,
    civicCenter: {
      block: [4, 4],
      slots: {
        capitol: [0, 0],
        artMuseum: [1, 0],
        courthouse: [0, 1],
        unionStation: [1, 1],
      },
    },
    sideQuestBlocks: {
      "Coors Field": [6, 1],
      "Ball Arena": [6, 3],
      "16th Street Mall": [6, 5],
      "Empower Field at Mile High": [1, 6],
      "Confluence Park bridge": [3, 6],
      "Big Blue Bear": [5, 6],
      "Denver Athletic Club": [6, 6],
      "Red Rocks Amphitheatre": [0, 0],
      // Half marathons. The front edge (large block y) faces the camera.
      "Cherry Creek Trail": [2, 6],
      "Denver Zoo": [0, 6],
      "Denver Botanic Gardens": [4, 6],
    },
  },

  // One run mile builds one story. A leftover fraction stays on the lot.
  storiesPerMile: 1,

  buildingTypes: {
    skyscraper: { label: "Skyscraper", min: 20, max: 30 },
    office: { label: "Mid-rise office", min: 8, max: 12 },
    mixeduse: { label: "Mixed-use apartments", min: 4, max: 6 },
    rowhouse: { label: "Rowhouse / Victorian", min: 2, max: 3 },
    state: { label: "State building", min: 8, max: 12 },
    // perCity caps how many of this type the weighted picker may start.
    // Story heights stay min/max. A null or missing perCity means no cap.
    museum: { label: "Museum", min: 10, max: 15, perCity: 10 },
  },

  // Key order matters: weighted() walks the keys in insertion order.
  ringWeights: {
    core: { office: 58, skyscraper: 30, state: 7, museum: 5 },
    inner: { mixeduse: 82, office: 6, state: 7, museum: 5 },
    outer: { rowhouse: 86, mixeduse: 6, state: 4, museum: 4 },
  },

  landmarks: {
    // The name strings here are what the replay stores. The popup shows
    // the real-world name from src/lib/landmarkNames.js. Edit that file
    // to change what a tap says. Editing a name here changes the log.
    // max is how many of that landmark the city may hold. 1 is the default
    // for a milestone landmark. Cathedral is the exception: it is one
    // building per milesPer banked run miles, and max null means no ceiling.
    unionStation: { name: "Union Station", cumulativeRunMiles: 100, max: 1 },
    courthouse: { name: "Courthouse", runsInWindow: 12, windowDays: 30, max: 1 },
    artMuseum: {
      name: "Denver Art Museum",
      minDistance: 5,
      afterRuns: 20,
      max: 1,
    },
    cathedral: {
      name: "Cathedral Basilica",
      milesPer: 200,
      max: null,
    },
    capitol: {
      name: "State Capitol",
      unlockCumulativeRunMiles: 250,
      milesToBuild: 13.1,
      pauseCurrentBuilding: true,
      max: 1,
    },
  },

  parks: {
    maxRunsInWeek: 1,
    maxGapDays: 21,
    weekStartsOn: 1,
    namedParks: ["Cheesman Park", "Washington Park", "City Park"],
    genericName: "Neighborhood Park",
  },

  // halfMarathon and fullMarathon are lifetime ordered lists. One qualifying
  // run unlocks the next unused name and then stops, so a single long run
  // cannot skip ahead. Walks and rides are year-to-date miles inside one
  // calendar year: the list is checked in order, and a name stays earned.
  // Weight sessions do not consult these lists.
  sideQuests: {
    halfMarathon: {
      miles: 13.1,
      names: ["Cherry Creek Trail", "Denver Zoo", "Denver Botanic Gardens"],
    },
    fullMarathon: {
      miles: 26.2,
      names: ["Big Blue Bear", "Denver Athletic Club"],
    },
    ride: [
      { name: "Coors Field", miles: 10 },
      { name: "Ball Arena", miles: 25 },
      { name: "Empower Field at Mile High", miles: 50 },
    ],
    walk: [
      { name: "Confluence Park bridge", miles: 10 },
      { name: "16th Street Mall", miles: 25 },
      { name: "Red Rocks Amphitheatre", miles: 50 },
    ],
  },

  // A Monday-start week with at least one run is a streak week. The first
  // afterWeeks weeks of a streak earn nothing. Each finished week after
  // that adds one vehicle, cycling through types. A missed week starts the
  // count over and does not remove vehicles already earned. maxAnimated is
  // how many of those vehicles the overlay draws. The rest still exist.
  // speedMultiplier is only the drawing pace of the streak traffic
  // (car, truck, navy bus, police). 1 is the original lap. It does not
  // change the yellow ultra bus or the light rail.
  vehicles: {
    afterWeeks: 2,
    types: ["car", "truck", "bus", "police"],
    maxAnimated: 16,
    speedMultiplier: 0.75,
  },

  // Lifetime walk miles, not the year-to-date landmark totals. The city
  // stores floor(miles / milesPerPerson) people. maxAnimated is the cap
  // on how many walkers the overlay draws. speedMultiplier slows the
  // sidewalk travel and the two-frame step together. 1 is the original walk.
  pedestrians: {
    milesPerPerson: 0.25,
    maxAnimated: 32,
    speedMultiplier: 0.5,
  },

  // A single run strictly longer than overMiles unlocks the next transit
  // piece. types cycles forever: the fourth ultra is another bike route.
  // The city draws these on the overlay, so this list never repaints the
  // cached skyline texture.
  transit: {
    overMiles: 26.2,
    types: ["bike", "bus", "lightRail"],
  },

  // Race day is a local calendar date on the save, not a milestone.
  // The celebration lasts that whole local day. confetti and paradeMs
  // only change the overlay; they do not rebuild the city texture.
  raceDay: {
    confetti: 36,
    paradeMs: 9000,
  },

  // City-specific landmarks. Denver's replay never reads this object, so
  // Union Station, the Capitol, and the lot map stay put. Austin's three,
  // Tokyo's Skytree, Flagstaff's square and dome, and Boston's finish line
  // and Fenway are the only entries.
  // `at` is
  // [blockX, blockY, lotX, lotY] on the 7×7 map. The lot is held empty
  // until the landmark unlocks, which is what keeps it off someone else's
  // building. A road tile (block coordinate where the lot index would land
  // on a multiple of blockLots + 1) is not a valid `at`.
  cities: {
    Austin: {
      landmarks: {
        lbjLibrary: {
          name: "LBJ Presidential Library",
          // Lifetime run miles. The Texas Capitol is the shared capitol
          // slot and still unlocks at landmarks.capitol (250).
          cumulativeRunMiles: 500,
          max: 1,
          // Its own lot, east of the civic square, not one of the four
          // civic slots the Capitol and the Blanton already use.
          at: [5, 3, 0, 1],
        },
        marthasGallery: {
          name: "Martha's Art Gallery",
          // A new pace PR. The first run of at least minDistance miles only
          // sets the best pace. The next one that is faster per mile is the
          // PR, and that is the only one that builds the gallery. afterRuns
          // is 0 so it does not wait the 20 runs the Blanton waits. max 1
          // means a later PR does not add a second gallery.
          minDistance: 5,
          afterRuns: 0,
          max: 1,
          // Across the street from the Blanton (the artMuseum civic slot).
          at: [5, 4, 0, 0],
        },
        rockmansBakery: {
          name: "Rockman's Bakery",
          // How many lifetime runs must start before beforeHour:00 local.
          // 6 means 5:59 counts and 6:00 does not. The clock is Strava's
          // start_date_local, not the server's timezone.
          earlyRuns: 10,
          beforeHour: 6,
          max: 1,
          // A corner lot in the same block as the gallery, closer to the
          // camera, so the awning has a street of its own.
          at: [5, 4, 1, 1],
        },
      },
    },
    // Tokyo shares every other milestone with Denver and Austin. The
    // Skytree is the one extra, on the same 500-mile line as the library,
    // on its own lot so a tower does not take the civic square. The
    // gallery and the bakery are not in this object, so a Tokyo replay
    // does not earn them.
    Tokyo: {
      landmarks: {
        tokyoSkytree: {
          name: "Tokyo Skytree",
          cumulativeRunMiles: 500,
          max: 1,
          // East of the civic square, one lot over from the library's
          // tile, so the two cities are not standing on the same square
          // if you compare the maps. [blockX, blockY, lotX, lotY].
          at: [5, 3, 1, 0],
        },
      },
    },
    // Flagstaff shares every other milestone with Denver, Austin, and Tokyo.
    // Two extras, each on its own lot, so neither one takes the civic square
    // the Weatherford and the depot already use. Heritage Square is 250
    // lifetime miles, the same number that starts the Weatherford, and it
    // is a different slot: the hotel still has to be built with the next
    // 13.1 miles. The Skydome is the 500-mile line the library and the
    // Skytree use. The gallery and the bakery are not in this object, so a
    // Flagstaff replay does not earn them.
    Flagstaff: {
      landmarks: {
        heritageSquare: {
          name: "Heritage Square",
          cumulativeRunMiles: 250,
          max: 1,
          // South of the civic square, on a lot the camera can see.
          // [blockX, blockY, lotX, lotY]. Not a road, and not a side-quest block.
          at: [3, 5, 0, 1],
        },
        walkupSkydome: {
          name: "Walkup Skydome",
          cumulativeRunMiles: 500,
          max: 1,
          // East of downtown, not the library's tile and not the Skytree's,
          // so the three cities are not standing on the same square.
          at: [6, 2, 0, 1],
        },
      },
    },
    // Boston shares every other milestone with Denver, Austin, Tokyo, and
    // Flagstaff. Two extras, each on its own lot, so neither one takes the
    // civic square the Old State House already uses. The finish line is 250
    // lifetime miles, the same number that starts the Old State House, and
    // it is a different slot: the State House still has to be built with the
    // next 13.1 miles. Fenway is the 500-mile line the library, the Skytree,
    // and the Skydome use. The gallery and the bakery are not in this
    // object, so a Boston replay does not earn them.
    Boston: {
      landmarks: {
        boylstonFinish: {
          name: "Boylston Street",
          cumulativeRunMiles: 250,
          max: 1,
          // South of downtown, on a lot the camera can see. Not the
          // Heritage Square tile, not a road, and not a side-quest block.
          // [blockX, blockY, lotX, lotY].
          at: [2, 5, 1, 0],
        },
        fenwayPark: {
          name: "Fenway Park",
          cumulativeRunMiles: 500,
          max: 1,
          // East of downtown, not the Skydome's tile and not the Skytree's,
          // so the cities are not standing on the same square.
          at: [6, 4, 0, 1],
        },
      },
    },
  },
};

export default rules;
