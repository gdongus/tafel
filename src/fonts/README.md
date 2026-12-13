# Roboto 350 and 700

The two static TrueType subsets are generated from the Latin and Latin Extended
files in `@fontsource-variable/roboto@5.3.1`. Both are distributed under the
[SIL Open Font License 1.1](OFL.txt). Each HTML copy includes the license in the
**Licenses** dialog. Exported PDFs include the license with the font data.

The build uses the checked-in gzip files and PDF glyph metrics. To regenerate
them with FontTools 4.61.1 and Brotli, extract the Fontsource package and run
the following from the repository root.

```sh
python3 src/fonts/prepare.py /path/to/package/files
```

Commit both generated fonts and `metrics.ts` together. The board and PDF writer
share the light font. The PDF writer loads the bold font only when needed.
