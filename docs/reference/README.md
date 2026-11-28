# Reference

- [The type vocabulary](types.md): every notation `schema<T>()` reads, with the `types.*` call it
  becomes, and the macros.
- [Build errors and warnings](build-diagnostics.md): everything `rbxts-transformer-netweave` can
  say, with the cause and the fix.
- [Settings and versions](configuration.md): what `tsconfig.json` needs, the options of the
  plugins entry, and the versions the transformer is pinned to.
- [Known limitations](limitations.md): what does not work yet, the open issues of netweave that
  a roblox-ts game meets as well, and the ones these packages fix or type away.

The types themselves are documented where they are declared: every public name of
`@rbxts/netweave` has a comment that the editor shows on hover.

The lists on these pages are held against the code by the repository's checks. A message the
transformer gains or loses, a name the declarations gain or lose and a version that changes each
fail a check until the page says the same.
