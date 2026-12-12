# Roboto 350

Die WOFF2-Datei ist ein statischer Ausschnitt aus `@fontsource-variable/roboto@5.3.1`
(`files/roboto-latin-wght-normal.woff2`). Die Quelle und der Ausschnitt stehen unter
der [SIL Open Font License 1.1](OFL.txt). Der Lizenztext wird über das Lizenzmenü
in jede HTML-Datei eingebunden.

Für den normalen Build genügt die eingecheckte Datei. Zum erneuten Erzeugen mit
FontTools 4.61.1 und Brotli im Verzeichnis der entpackten Fontsource-Dateien:

```python
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

font = TTFont('files/roboto-latin-wght-normal.woff2')
instantiateVariableFont(font, {'wght': 350}, inplace=True)
glyphs = subset.Subsetter(options=subset.Options(hinting=False, layout_features=['kern']))
glyphs.populate(unicodes=[*range(32, 127), *map(ord, 'ÄÖÜäöüß€„“”’–—…')])
glyphs.subset(font)
font.save('roboto-350.woff2')
```
