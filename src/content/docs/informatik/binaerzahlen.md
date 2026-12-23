---
title: Binärzahlen
description: Wie Computer Zahlen nur mit 0 und 1 darstellen.
sidebar:
  order: 99
---

Computer speichern Zahlen mit nur zwei Ziffern: **0** und **1**. Eine einzelne solche Stelle heißt **Bit**.

## Stellenwerte

Im Dezimalsystem ist jede Stelle zehnmal so viel wert wie die Stelle rechts daneben. Im Binärsystem ist sie doppelt so viel wert.

| Stellenwert | 8 | 4 | 2 | 1 |
| ----------- | - | - | - | - |
| Bit         | 1 | 0 | 1 | 1 |

Zähle die Stellenwerte zusammen, unter denen eine 1 steht: 8 + 2 + 1 = **11**.

## In Python

```python
print(bin(11))         # 0b1011
print(int("1011", 2))  # 11
```

## Probiere es aus

1. Welche Dezimalzahl ist `0110`?
2. Schreibe die Zahl 13 als Binärzahl.
3. Welche ist die größte Zahl, die du mit vier Bits darstellen kannst?

<details>
<summary>Lösungen anzeigen</summary>

1. 4 + 2 = 6
2. 8 + 4 + 1, also `1101`
3. `1111`, das ist 8 + 4 + 2 + 1 = 15

</details>
