# SpeedDreams-Web — Speed Dreams

Standalone WebAssembly candidate using port revision 87fd141f92450405d795b15d91c276a6faf0882d, Emscripten 4.0.7 and pinned CMake. Previous local menu startup passed; the full site directory measured 272,554,071 bytes.

[Back to OpenArcade](https://aksharghatole.github.io/OpenArcade/)

Run 47071468977 entered Brno RACE state but failed the changing-frame test: it logged the native pre-race pause and stopped the engine. The new test presses Return (upstream RmReadyToRace binding) and requires the engine to restart before comparing frames. This fix is not yet verified. No claim of demonstrated player control or completed race.

The build records exact source checkouts and notice inventory, independently checks site size, validates each archive and runs private browser tests. Only diagnostics are uploaded. Before publication, review every included asset (including the base assets, bundled cars and tracks), dependencies, preserve notices, and provide corresponding source for GPL binaries and modifications. No unreviewed game assets committed or published. Future deployment should use independent GitHub Pages on main after clearance. No upstream contributions to the port's NOAI project.

Port source: https://github.com/wasmga-me/speed-dreams-wasm/tree/87fd141f92450405d795b15d91c276a6faf0882d
