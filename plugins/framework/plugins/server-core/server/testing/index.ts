// The app's server registry (the committed main composition), for a suite that
// boots a slice of it: each entry's loader and its codegen-derived
// `dependsOn`, from which a `dependsOn` closure is the graph to boot.
//
// A barrel of its own, never `core/testing`'s: the registry's loaders
// `import()` every server barrel, so a module importing it has every server
// plugin in its import closure — and so in its test digest (`./equin test`'s
// verdict key, the push gate's "affected" test). Only a suite that really
// boots from the registry imports this; `core/testing`'s helpers stay off it.
export { serverEntries } from "../../core/server.generated";
