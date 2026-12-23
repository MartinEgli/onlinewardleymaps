# Legacy vertical axis directives

The historical directive `y-axis My Label->Min->Max` is unsupported: custom Y-axis labels were removed upstream. Such a directive now produces a diagnostic on its original source line rather than a false dependency. Remove the directive to retain the standard Value Chain axis, or use `valuechain --hide` to hide it. The current `evolution` directive for the horizontal evolution labels is unchanged.

An ordinary component name starting with `y-axis` can be quoted in the dependency declaration, for example `"y-axis Service"->B`. Maps with the unsupported legacy command must be corrected before offline export; the renderer does not invent a replacement vertical axis.
