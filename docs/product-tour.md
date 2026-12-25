# Product tour

The screens can be tried at **[denisvr.github.io/AgroSolutions](https://denisvr.github.io/AgroSolutions/)**. That page is only a demonstration: the data is made up and [no service runs behind it](running-locally.md#the-demonstration-page).

The pages of the application. The screenshots show version 2.0 in English, with simulated data. Version 1, on Azure in February 2026, is in the [recorded demo](https://www.youtube.com/watch?v=s24TW8aGrFE) (13 minutes, in Portuguese).

The front end was rewritten for version 2.0 around the question a farmer has when opening it: which field needs me now, and why? Every page has a light and a dark theme, works on a phone, and refreshes by itself while it is visible.

<img src="images/app-phone.png" alt="The dashboard on a phone, in the dark theme: selectors, simulation, a critical state with its reason, and the soil moisture" width="260">

The app speaks Portuguese, English, Spanish and French. It opens in the language of the browser, or in English when that is another one, and the selector in the menu and on the sign-in page changes it at once, with dates and numbers. The names of farms and fields stay as they were typed. Alerts opened before this feature, and the details some errors bring from the API, exist only in Portuguese; in the other languages, an error is explained by its status.

There are no physical sensors. For the weather history simulation, the temperature and rainfall are **real hourly history from Open-Meteo** for the coordinates of the field, with slight noise added. Soil moisture is estimated from them: rain adds water, heat evaporates it.

## Dashboard

![Dashboard of one field: farm, field and period selectors, the simulation, the state and its reason, five cards with numbers and three charts](images/app-dashboard.png)

The home page: one field at a time, opening on the one that needs attention, or on the last one seen in the session. Without fields or readings, the app opens the map instead.

From top to bottom:

- Selectors of farm and field, the period (24 hours, 7 days or 30 days), refresh and the sensor simulation.
- The state of the field and its reason.
- Cards with soil moisture and temperature (the last value, and the range and average of the period), rainfall of the period and its wettest hour or day, open alerts and the last reading.
- Charts of soil moisture with the drought limit, temperature and rainfall. Hours without readings are left empty. The same values are available in a table.
- The open alerts and the forecast.

Two tabs give the detail:

| Tab | What it shows |
|---|---|
| Rules | How close each rule is to opening an alert, and which ones are open |
| Readings | The raw readings with a period filter, and the [key of the sensors](running-locally.md#sending-readings-as-a-sensor) of this field |

The forecast gives the next 5 days from Open-Meteo. Each area loads on its own and shows its own error, so a failed call never looks like missing data. A field without readings shows "no data" and dashes, never zeros.

The version 1 dashboard also had a risk score, trends and written "insights". They are gone: their weights were invented in the front end and competed with the [rule engine](alert-engine.md).

## Map

![Map page: three fields need attention; each field has its state, soil moisture against the limit of its crop, and a place on the map](images/app-map.png)

The title is the answer: how many fields need attention.

- Each field has one state, worst first: **critical**, **warning** (an open alert, or moisture below the limit of the crop), **no data** (no reading ever, or none received in the last 24 hours and no open alert) and **normal**.
- Each row says why in one sentence, and shows soil moisture as a bar with a mark at the drought limit.
- The map marks each field at its own coordinates, or else at those of its farm. Fields at the same point share a marker. A button on the map shows all of them again.
- With more than one farm, a filter limits the list, the map and the title to one of them.

If the state cannot be loaded, fields appear as unavailable, never as normal. On first use, when no field has readings, the page offers to generate simulated data.

## Alerts

![Open alerts of every field, each with its severity, type, field, farm and a button to resolve it](images/app-alerts.png)

The open alerts of every field, critical first. Choosing one field also gives its resolved alerts, and a button that resolves all the open ones listed, after a confirmation.

An alert closes by itself when the condition ends, and can also be resolved by hand. Resolving does not change the field: if the condition continues, a new reading can raise the alert again after the interval of the rule (see [Alert engine](alert-engine.md#opening-and-closing-alerts)).

## Farms

![Farms and their fields, with the form that picks a location on a map](images/app-farms.png)

Farms and their fields on one page. A location is picked on a map, or typed.

## Rules

![The alert rules as sentences, each with its severity and when it closes](images/app-rules.png)

Each rule as a sentence: when it opens an alert and when it closes it. The sentences are built from the configuration that the [rule engine](alert-engine.md) uses.

## Simulation scenarios

| Scenario | Purpose |
|---|---|
| Weather history | Replays real weather for up to 60 days |
| `drought`, `norain` | Dry conditions |
| `heavyrain`, `waterlogging` | Excess water |
| `heat` | Sustained high temperature |
| `disease` | Warm and moist conditions that favour disease |
| `normal` | Healthy baseline |

The dashboard offers `normal`, `drought`, `heat`, `heavyrain`, `disease` and weather history (30 days); the others are available through the [API](running-locally.md#calling-an-api). Each simulation replaces the readings and alerts of the field, so scenarios do not mix. Readings are processed in the background: the page refreshes a few times and then asks you to use its refresh button if some are still missing. Weather history with a step above one hour gives each reading the rain of the hours skipped. Simulated readings then follow the same path as real ones: storage, outbox, RabbitMQ and rule engine ([diagram](../README.md#what-happens-when-you-simulate-a-drought)). An alert only appears if the simulated period is long enough for its rule.

## Video guide

| Time | Topic |
|---|---|
| [0:07](https://www.youtube.com/watch?v=s24TW8aGrFE&t=7s) | Architecture |
| [1:01](https://www.youtube.com/watch?v=s24TW8aGrFE&t=61s) | Pipelines |
| [2:10](https://www.youtube.com/watch?v=s24TW8aGrFE&t=130s) | Azure resources |
| [2:44](https://www.youtube.com/watch?v=s24TW8aGrFE&t=164s) | Prometheus and Grafana |
| [4:22](https://www.youtube.com/watch?v=s24TW8aGrFE&t=262s) | Kubernetes |
| [4:50](https://www.youtube.com/watch?v=s24TW8aGrFE&t=290s) | Sign-in and dashboard |
| [5:19](https://www.youtube.com/watch?v=s24TW8aGrFE&t=319s) | Simulations and alerts |
| [11:07](https://www.youtube.com/watch?v=s24TW8aGrFE&t=667s) | Rule engine |
