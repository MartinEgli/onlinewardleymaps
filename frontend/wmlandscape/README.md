# wmlandscape

`wmlandscape` is the rendering and editing engine used by OnlineWardleyMaps and the VS Code Wardley Maps extension.

## Install

```bash
npm install wmlandscape
```

## Build Locally

```bash
npm run build
```

## Publish

```bash
npm run prepublishOnly
npm publish --access public
```


## Optional typography

Use the existing theme objects unchanged, or opt in to a font override:

```js
const theme = MapStyles.withTypography(MapStyles.Presentation, {
  fontFamily: 'Aptos',
  fontSize: 18,
  fontWeight: '600',
});
```

Pass the returned theme as `mapStyleDefs`. Use its `fontFamily` on the root SVG element for standalone exports. Font families refer to local installed fonts; Arial and sans-serif are fallback choices. Font size is an integer from 8 to 36 pixels, and font weight is normal, bold or 100–900. Existing maps and theme objects remain unchanged; the API does not change component coordinates or dependencies. Font sizes and styles affect visual spacing, so review dense maps before exporting.
