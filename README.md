# SpeedDreams-Web — Speed Dreams

Standalone WebAssembly candidate using port revision 87fd141f92450405d795b15d91c276a6faf0882d, Emscripten 4.0.7 and pinned CMake. Previous local menu startup passed; the full site directory measured 272,554,071 bytes.

[Back to OpenArcade](https://aksharghatole.github.io/OpenArcade/)

Run 47071468977 entered Brno RACE state but failed the changing-frame test: it logged the native pre-race pause and stopped the engine. The new test presses Return (upstream RmReadyToRace binding) and requires the engine to restart before comparing frames. Standalone run 47090006046 passed: native engine resumed after Return, active Brno race rendered, and central-view pixels changed by 49.3% during the input interval. Keyboard delivery and evolving frames are verified; vehicle telemetry, lap completion and save persistence remain unverified.

The build records exact source checkouts and notice inventory, independently checks site size, validates each archive and runs private browser tests. Only diagnostics are uploaded. Before publication, review every included asset (including the base assets, bundled cars and tracks), dependencies, preserve notices, and provide corresponding source for GPL binaries and modifications. No unreviewed game assets committed or published. Future deployment should use independent GitHub Pages on main after clearance. No upstream contributions to the port's NOAI project.

Port source: https://github.com/wasmga-me/speed-dreams-wasm/tree/87fd141f92450405d795b15d91c276a6faf0882d

License review: the workflow now collects actual checked-out license and copyright texts, asset-folder notices and local source patches alongside exact revisions. Keyword matches are evidence only, not a finding of legal compatibility. The workflow remains diagnostic-only; source availability and asset-level review must precede publication.
