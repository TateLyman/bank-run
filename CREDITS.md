# Credits

## Pictures

Every figure is an engraving after J. J. Grandville (1803 to 1847), cut in wood by the engravers who worked with him, from *Public and Private Life of Animals*. The drawings were first published in 1842; the scan is of the 1877 London edition. They are historical. They were not drawn for this game, and they are in the public domain.

Scan: Internet Archive, [publicprivatelif00stahrich](https://archive.org/details/publicprivatelif00stahrich).

| Figure | Printed page |
|---|---|
| Hoopoe | [236](https://archive.org/download/publicprivatelif00stahrich/page/236_w1800.jpg) |
| Cockatoo, and the flying papers | [249](https://archive.org/download/publicprivatelif00stahrich/page/249_w1800.jpg) |
| Crow, gossips and hens | [144](https://archive.org/download/publicprivatelif00stahrich/page/144_w1800.jpg) |
| Cat | [283](https://archive.org/download/publicprivatelif00stahrich/page/283_w1800.jpg) |

The bank in the lobby is "The Panic: Run on the Fourth National Bank, No. 20 Nassau Street, New York City", a wood engraving from *Frank Leslie's Illustrated Newspaper*, 4 October 1873. Library of Congress, [item 2002723398](https://www.loc.gov/item/2002723398/), "No known restrictions on publication." It is cropped above a hole in the print.

`tools/cut_figures.py` lifts the ink from the page and cuts round each figure. Nothing was redrawn. The figures are split along drawn lines so that heads, beaks, hats and arms can turn.

## Letters

[Besley](https://github.com/indestructible-type/Besley), by Owen Earl of indestructible type*, after the Clarendon that Robert Besley's foundry issued in 1845. SIL Open Font License 1.1.

## Sound

Every sound in the game is a cut from a real recording. Nothing is synthesised. All of them come from the Internet Archive, and the licence shown is the one on each item page, read on 21 December 2026. `tools/cut_sounds.py` rebuilds every file from these originals.

- Music: "Carolina Shout", played by James P. Johnson, piano solo, recorded in New York on 18 October 1921, OKeh 4495, matrix S-70-260-C, as given on the item page.
- Most effects and crowds come from the USC Cinema and Sunset Editorial sound effects collection, preserved by Craig Smith.
- The close paper, coin, bell, glove, gavel and hall door recordings are by Nicholas A. Judy, from The Designer's Choice UCS Collection.

The hoopoe is voiced by a peacock, the crow by a raven, and the gossips by ducks. The cockatoo uses a cockatoo, a macaw and a reel of gulls or parrots.

| Sound | Source item | Original file | Licence | Cut from, in seconds |
|---|---|---|---|---|
| Hoopoe voice | [SSE Library BIRDS](https://archive.org/details/SSE_Library_BIRDS) | BIRDTrop_Peacock calls_CS_USC.wav | CC0 1.0 | 1.32 to 1.85, 2.76 to 3.02, 4.28 to 4.85, 5.50 to 6.03, 6.15 to 6.66, 6.83 to 7.15, 9.21 to 9.98, 11.40 to 11.86, 11.55 to 11.86, 12.15 to 12.44 |
| Crow voice | [SSE Library BIRDS](https://archive.org/details/SSE_Library_BIRDS) | BIRDMisc_Raven scolding_CS_USC.wav | CC0 1.0 | 8.09 to 8.44, 14.22 to 14.50, 16.56 to 16.80, 17.07 to 17.25, 17.52 to 17.72, 18.02 to 18.28, 19.04 to 19.25, 19.52 to 19.70, 21.56 to 21.90, 25.06 to 25.30, 25.47 to 25.70, 27.84 to 28.18, 37.68 to 37.96, 39.32 to 39.72, 41.10 to 41.35, 41.60 to 41.85, 43.96 to 44.32 |
| Cockatoo voice | [Red Library Animals Birds](https://archive.org/details/Red_Library_Animals_Birds) | R01-25-Squawking Gulls or Parrots.wav | CC0 1.0 | 7.67 to 7.95, 8.04 to 8.32, 9.54 to 10.10, 10.42 to 10.80, 12.49 to 12.86, 13.48 to 13.90, 13.55 to 13.90, 14.33 to 14.70 |
| Cockatoo voice | [SSE Library BIRDS](https://archive.org/details/SSE_Library_BIRDS) | BIRDTrop_Cockatoo screeches_CS_USC.wav | CC0 1.0 | 1.59 to 2.42, 2.86 to 3.72, 4.93 to 5.55 |
| Cockatoo voice | [SSE Library BIRDS](https://archive.org/details/SSE_Library_BIRDS) | BIRDTrop_McCaw parrot screams_CS_USC.wav | CC0 1.0 | 2.78 to 3.62 |
| Cat voice | [GOLD TAPE 12 Animals](https://archive.org/details/GOLD_TAPE_12_Animals) | G12-36-Cat Meows.wav | CC0 1.0 | 2.94 to 3.44, 3.86 to 4.26, 7.74 to 8.26, 10.24 to 10.88, 16.88 to 17.78, 18.54 to 18.80, 20.04 to 20.30, 20.81 to 21.30, 22.00 to 22.38, 22.94 to 23.26, 24.76 to 25.10 |
| Gossips voice | [Red Library Animals Birds](https://archive.org/details/Red_Library_Animals_Birds) | R30-32-Ducks Quack on Pond.wav | CC0 1.0 | 3.76 to 4.02, 5.35 to 5.63, 5.86 to 6.08, 6.30 to 6.50, 6.92 to 7.20, 8.06 to 8.28, 8.68 to 8.90, 8.68 to 8.92, 9.27 to 9.50, 9.91 to 10.10, 10.65 to 10.76 |
| Hens voice | [Red Library Animals Birds](https://archive.org/details/Red_Library_Animals_Birds) | R05-05-Chickens Clucking.wav | CC0 1.0 | 3.44 to 3.76, 4.66 to 4.77, 4.83 to 4.95, 5.08 to 5.18, 5.22 to 5.33, 7.38 to 7.72, 8.98 to 9.34, 12.74 to 13.08, 16.45 to 16.53, 16.64 to 16.73, 16.84 to 16.93 |
| Hens voice | [Red Library Animals Birds](https://archive.org/details/Red_Library_Animals_Birds) | R01-09-Chickens Agitated and Excited.wav | CC0 1.0 | 1.26 to 1.78, 4.17 to 4.30, 4.50 to 4.68 |
| Hens voice | [Red Library Animals Birds](https://archive.org/details/Red_Library_Animals_Birds) | R01-57-Chickens Clucking and Shrieking.wav | CC0 1.0 | 7.17 to 7.62 |
| Slam | [The Designer's Choice, Objects](https://archive.org/details/Designers-Choice-Collection-Objects) | OBJMisc-Blue Snowball Microphone, CU_Gavel, Hits, Auction, Judge, Courtroom_Nicholas Judy_TDC.wav | CC0 1.0 | 0.09 to 0.40 |
| Slam | [SSE Library METAL](https://archive.org/details/SSE_Library_METAL) | METLCrsh_Heavy metal objets crashing on stone floor;_CS_USC.wav | CC0 1.0 | 2.22 to 2.60 |
| Slam | [Red Library Doors](https://archive.org/details/Red_Library_Doors) | R09-01-Metal Door Slam.wav | CC0 1.0 | 0.59 to 0.95, 1.00 to 3.20 |
| Slam | [SSE Library WOOD](https://archive.org/details/SSE_Library_WOOD) | WOODImpt_Battering ram hits castle door; big wooden_CS_USC.wav | CC0 1.0 | 4.24 to 5.15 |
| Slam | [Red Library Doors](https://archive.org/details/Red_Library_Doors) | R26-04-Castle Door or Gate.wav | CC0 1.0 | 21.30 to 22.20 |
| Slam | [GOLD TAPE 31 Doors](https://archive.org/details/GOLD_TAPE_31_Doors) | G31-05-Wooden Door Slam.wav | CC0 1.0 | 11.63 to 13.60 |
| Slam | [The Designer's Choice, Doors](https://archive.org/details/Designers-Choice-Collection-Doors) | DOORWood-Samsung Galaxy Smartphone, CU_Close, Reverberant_Nicholas Judy_TDC.wav | CC0 1.0 | 0.05 to 1.20 |
| Stamp | [Red Library Foley Props 2](https://archive.org/details/Red_Library_Foley_Props_2) | R19-09-Putting Objects onto Wooden Table.wav | CC0 1.0 | 4.00 to 4.30 |
| Stamp | [The Designer's Choice, Objects](https://archive.org/details/Designers-Choice-Collection-Objects) | OBJMisc-Blue Snowball Microphone, CU_Gavel, Hits, Auction, Judge, Courtroom_Nicholas Judy_TDC.wav | CC0 1.0 | 1.50 to 1.60 |
| Stamp | [The Designer's Choice, Objects](https://archive.org/details/Designers-Choice-Collection-Objects) | OBJBook-Blue Snowball Microphone_Comic Book, Drop to Floor_Nicholas Judy_TDC.wav | CC0 1.0 | 0.02 to 0.16 |
| Stamp | [The Designer's Choice, Objects](https://archive.org/details/Designers-Choice-Collection-Objects) | OBJOffc-Blue Snowball Microphone, CU_Stapler, On Paper, No Staple_Nicholas Judy_TDC.wav | CC0 1.0 | 4.62 to 4.70 |
| Bell | [The Designer's Choice, Bells](https://archive.org/details/Designers-Choice-Collection-Bells) | BELLHand-Blue Snowball Microphone, CU_Ding_Nicholas Judy_TDC.wav | CC0 1.0 | 0.03 to 0.86 |
| Tick | [Red Library Machines 2](https://archive.org/details/Red_Library_Machines_2) | R20-16-Mechanical Clock Tick-Tocks.wav | CC0 1.0 | 4.21 to 4.34, 4.71 to 4.85, 5.72 to 5.85, 6.22 to 6.36, 6.73 to 6.87 |
| Thump | [Red Library Impacts](https://archive.org/details/Red_Library_Impacts) | R28-55-Thumps on Large Hollow Wooden Surface.wav | CC0 1.0 | 0.52 to 0.97, 2.69 to 3.17, 12.09 to 12.45 |
| Thump | [The Designer's Choice, Objects](https://archive.org/details/Designers-Choice-Collection-Objects) | OBJMisc-Blue Snowball Microphone, CU_Gavel, Hits, Auction, Judge, Courtroom_Nicholas Judy_TDC.wav | CC0 1.0 | 3.19 to 3.40, 4.89 to 5.10, 6.50 to 6.80 |
| Paper slap | [Red Library Fights](https://archive.org/details/Red_Library_Fights) | R15-17-Series of Slaps.wav | CC0 1.0 | 1.79 to 1.82, 2.96 to 3.02, 5.24 to 5.27 |
| Paper slap | [Red Library Foley Props 1](https://archive.org/details/Red_Library_Foley_Props_1) | R15-04-Newspaper Being Opened.wav | CC0 1.0 | 1.00 to 1.27 |
| Paper slap | [The Designer's Choice, Objects](https://archive.org/details/Designers-Choice-Collection-Objects) | OBJBook-Blue Snowball Microphone_Comic Book, Drop to Floor_Nicholas Judy_TDC.wav | CC0 1.0 | 0.02 to 0.30 |
| Flutter | [The Designer's Choice, Objects](https://archive.org/details/Designers-Choice-Collection-Objects) | OBJBook-Blue Snowball Microphone_Book, Page, Turn NN_Nicholas Judy_TDC.wav (NN = 01, 04, 05, 06) | CC0 1.0 | 01: 0.25 to 0.86; 04: 0.05 to 1.00; 05: 0.09 to 1.00; 06: 0.25 to 1.00 |
| Flutter | [Red Library Foley Props 2](https://archive.org/details/Red_Library_Foley_Props_2) | R19-10-Sheet of Paper Movement and Crumple.wav | CC0 1.0 | 3.33 to 4.40 |
| Felt | [Red Library Fights](https://archive.org/details/Red_Library_Fights) | R15-20-Padded Hits.wav | CC0 1.0 | 3.16 to 3.40, 5.78 to 6.00, 9.57 to 9.85, 12.55 to 12.85 |
| Felt | [The Designer's Choice, Cloth](https://archive.org/details/Designers-Choice-Collection-Cloth) | CLOTHImpt-Blue Snowball Microphone, CU_Glove Slap_Nicholas Judy_TDC.wav | CC0 1.0 | 0.02 to 0.25 |
| Coins | [The Designer's Choice, Objects](https://archive.org/details/Designers-Choice-Collection-Objects) | OBJCoin-Samsung Galaxy Smartphone, CU_Quarter, Drop, Spin NN_Nicholas Judy_TDC.wav (NN = 05, 06, 09, 10) | CC0 1.0 | 05: 0.01 to 0.45; 06: 0.01 to 0.45; 09: 0.01 to 0.45; 10: 0.00 to 0.45 |
| Coins | [The Designer's Choice, Objects](https://archive.org/details/Designers-Choice-Collection-Objects) | OBJCoin-Samsung Galaxy Smartphone_Dime, Drop, Spin NN_Nicholas Judy_TDC.wav (NN = 01, 04, 05) | CC0 1.0 | 01: 0.01 to 0.45; 04: 0.01 to 0.45; 05: 0.00 to 0.45 |
| Coins | [The Designer's Choice, Objects](https://archive.org/details/Designers-Choice-Collection-Objects) | OBJCoin-Samsung Galaxy Smartphone, CU_Penny, Drop, Spin NN_Nicholas Judy_TDC.wav (NN = 02, 04) | CC0 1.0 | 02: 0.01 to 0.45; 04: 0.02 to 0.45 |
| Coins | [The Designer's Choice, Objects](https://archive.org/details/Designers-Choice-Collection-Objects) | OBJCoin-Samsung Galaxy Smartphone, CU_Nickel, Drop, Spin NN_Nicholas Judy_TDC.wav (NN = 01, 03) | CC0 1.0 | 01: 0.01 to 0.45; 03: 0.02 to 0.45 |
| Payout | [Red Library Foley Props 1](https://archive.org/details/Red_Library_Foley_Props_1) | R15-81-Metal Clanking Coins.wav | CC0 1.0 | 0.34 to 1.95, 0.70 to 1.95, 1.35 to 1.95, 2.50 to 3.68 |
| Payout | [The Designer's Choice, Objects](https://archive.org/details/Designers-Choice-Collection-Objects) | OBJCoin-Samsung Galaxy Smartphone, CU_Nickel, Drop, Spin NN_Nicholas Judy_TDC.wav (NN = 01, 03) | CC0 1.0 | 01: 0.01 to 0.30; 03: 0.02 to 0.30 |
| Payout | [The Designer's Choice, Objects](https://archive.org/details/Designers-Choice-Collection-Objects) | OBJCoin-Samsung Galaxy Smartphone, CU_Penny, Drop, Spin NN_Nicholas Judy_TDC.wav (NN = 02, 03, 04, 08) | CC0 1.0 | 02: 0.01 to 0.30; 03: 0.01 to 0.30; 04: 0.02 to 0.30; 08: 0.01 to 0.30 |
| Payout | [The Designer's Choice, Objects](https://archive.org/details/Designers-Choice-Collection-Objects) | OBJCoin-Samsung Galaxy Smartphone, CU_Quarter, Drop, Spin NN_Nicholas Judy_TDC.wav (NN = 05, 06, 08, 09, 10) | CC0 1.0 | 05: 0.01 to 0.30; 06: 0.01 to 0.30; 08: 0.01 to 0.30; 09: 0.01 to 0.30; 10: 0.00 to 0.30 |
| Payout | [Red Library Foley Props 5](https://archive.org/details/Red_Library_Foley_Props_5) | R27-31-Bag of Treasure Moves or Spills.wav | CC0 1.0 | 1.62 to 4.00 |
| Payout | [The Designer's Choice, Objects](https://archive.org/details/Designers-Choice-Collection-Objects) | OBJCoin-Samsung Galaxy Smartphone_Dime, Drop, Spin NN_Nicholas Judy_TDC.wav (NN = 01, 05, 09) | CC0 1.0 | 01: 0.01 to 0.30; 05: 0.00 to 0.30; 09: 0.02 to 0.30 |
| Creak | [SSE Library DOORS](https://archive.org/details/SSE_Library_DOORS) | DOORWood_Large wooden door opens with extreme creak;_CHS_USC.wav | CC0 1.0 | 2.75 to 5.20, 17.05 to 18.90 |
| Knocks | [Red Library Doors](https://archive.org/details/Red_Library_Doors) | R09-39-Persistent Knocks.wav | CC0 1.0 | 0.23 to 2.42, 3.23 to 5.40, 6.15 to 8.06, 8.68 to 9.76 |
| Hall reverb | [The Designer's Choice, Doors](https://archive.org/details/Designers-Choice-Collection-Doors) | DOORWood-Samsung Galaxy Smartphone, CU_Close, Reverberant_Nicholas Judy_TDC.wav | CC0 1.0 | 0.14 to 1.25 |
| Music | [Carolina Shout, JV-230](https://archive.org/details/JV-230-1921-QmXkoUs7tLhNTWr8orLGymit2Ht6Y3Jf677hsrgvNEoEVM.mp3) | the MP3 of the same name | CC0 1.0 | 119.15 to 156.23 |
| Calm crowd | [SSE Library CROWDS](https://archive.org/details/SSE_Library_CROWDS) | CRWDQuiet_Courtroom pre trial murmuring_CS_USC.wav | CC0 1.0 | 8.22 to 15.83 |
| Calm crowd | [GOLD TAPE 28 29 30 Crowds](https://archive.org/details/GOLD_TAPE_28_29_30_Crowds) | G28-10-Indoor Crowd Murmur - Constant.wav | CC0 1.0 | 6.00 to 20.82 |
| Worried crowd | [SSE Library CROWDS](https://archive.org/details/SSE_Library_CROWDS) | CRWDWalla_Excited unhappy crowd walla_CS_USC.wav | CC0 1.0 | 15.23 to 30.22 |
| Panicked crowd | [SSE Library CROWDS](https://archive.org/details/SSE_Library_CROWDS) | CRWDPanic_Medium distance panic crowd screams as it_CS_USC.wav | CC0 1.0 | 1.86 to 10.00 |
| Hens underneath | [Red Library Animals Birds](https://archive.org/details/Red_Library_Animals_Birds) | R01-60-Agitated Chickens in Hen House.wav | CC0 1.0 | 8.54 to 20.82 |
