# Cut-out figures

Cut from J. J. Grandville's engravings in *Public and Private Life of Animals* (drawn 1842, 1877 London edition). The engravings are in the public domain. They are historical and were not drawn for this game.

Scan: Internet Archive, [publicprivatelif00stahrich](https://archive.org/details/publicprivatelif00stahrich).

| Files | Printed page | Size |
|---|---|---|
| `hoopoe` | 236 | 1046 x 2072 |
| `cockatoo` | 249 | 1190 x 1583 |
| `paper1` to `paper4` | 249 | 235 to 297 wide |

Each figure has two layers of the same size:

- `*_ink.png` is the engraved line work.
- `*_sil.png` is the solid shape that sits behind it.

Both are black with transparency, so use them as masks and paint each with any colour. On black paper, paint the shape red and the ink black. Don't invert the ink.

## Hinges

Show the same cut-out once per part, each with its own CSS `clip-path` and `transform-origin`. Parts are listed back to front. The shapes overlap so small turns leave no gap.

### Hoopoe

| Part | Pivot | Clip shape |
|---|---|---|
| Head | `58% 28%` | `polygon(0 0,100% 0,100% 27.4%,66% 27.4%,60% 30%,38% 30%,30% 23.4%,0 23.4%)` |
| Body | `50% 100%` | `polygon(27% 23.5%,36% 24.5%,50% 25.1%,64% 26.4%,68% 28.6%,100% 30%,100% 100%,0 100%,0 30%)` |

### Cockatoo

| Part | Pivot | Clip shape |
|---|---|---|
| Left arm | `27% 27%` | `polygon(0 7%,14% 11%,23% 21%,35% 25%,35% 29%,22% 34%,13% 31%,6% 20%,0 15%)` |
| Right arm | `60% 31%` | `polygon(58% 23.5%,72% 21%,86% 18.5%,100% 18%,100% 27%,83% 28%,79% 33%,63% 36%,56% 38%,52% 30%)` |
| Body | `42% 100%` | `polygon(12.5% 29%,21% 27.2%,30.5% 24.5%,34% 25.4%,40% 26.6%,52% 25.8%,60% 24.6%,64% 30%,62.5% 36%,62% 40%,100% 60%,100% 100%,0 100%,0 35%)` |
| Jaw | `40% 21.5%` | `polygon(32.4% 22%,37.5% 21%,39% 23.5%,35% 26%,32.4% 24.8%)` |
| Head | `42% 29%` | `polygon(27% 16%,40% 15%,56% 0,88% 0,88% 17%,78% 19.4%,66% 21.2%,57% 24.6%,51.5% 27.4%,47% 28.6%,41% 29%,36.5% 28.2%,34.6% 25.6%,37% 23.6%,37% 21.4%,33% 22%,27% 23%)` |

Left and right are as you see them on screen. Tested turns: heads up to 9 degrees, arms up to 8, jaw about 13.
