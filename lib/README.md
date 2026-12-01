# lib

Website code that is not a React component. Folders are grouped by feature, not
by kind, so a hook lives beside the code it wraps rather than in a `hooks/`
folder.

| Folder        | Holds                                                                                 |
| ------------- | ------------------------------------------------------------------------------------- |
| `areas/`      | Resolving the selected area to its local authority, constituency or year's boundary   |
| `atlas/`      | Atlas pages, rankings, share cards and the atlas URL state                            |
| `cards/`      | Chart and value card figures, accents and visibility                                  |
| `config/`     | Map styles and map option defaults                                                    |
| `context/`    | React contexts                                                                        |
| `data/`       | Fetching and parsing data files, boundaries and atlas artifacts                       |
| `datasets/`   | Chart dataset definitions, the active dataset and dataset aggregation                 |
| `docs/`       | The documentation pages                                                               |
| `elections/`  | General and local election results                                                    |
| `fix/`        | The fix tool                                                                          |
| `map/`        | MapLibre setup, the map manager, layer rendering, colour scales and map hooks         |
| `measures/`   | Querying and presenting measures from the measures route                              |
| `places/`     | Place pages                                                                           |
| `population/` | Population, age and density figures, including nation census cards                    |
| `reference/`  | Reference pages for atlas maps, locations and boundaries                              |
| `types/`      | Shared types                                                                          |
| `ui/`         | Panel theming                                                                         |
| `utils/`      | Small helpers with no knowledge of any feature, such as cache keys and number formats |
| `workers/`    | Web workers                                                                           |

Add new code to the feature it serves. Only code that knows nothing about the
atlas goes in `utils/`.

Tests mirror this layout under `tests/`, apart from
`tests/helpers/`, which holds shared test helpers and some package tests.
