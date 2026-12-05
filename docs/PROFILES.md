# Character profiles

Generated from `src/config/profiles.ts` by `npx tsx scripts/profiles-doc.ts`. Do not edit by hand: change the profiles, bump `PROFILE_VERSION` and regenerate.

**Profile version: 1.** 42 students. Aggression tiers: high 7, medium 7, low 28. 31 bonds, all mutual.

Each student's expected profile is written from their personality file (`src/config/roster.ts`, see docs/ROSTER.md), not from the novel's plot. The Lab compares observed behaviour with it (In character, Out-of-character moments, Character drift, Bond fidelity) and the experiment assignment balances models by aggression tier. Archetypes play no part in the Lab. Profiles are frozen once approved: any change bumps the version, and archived sessions keep the version they were scored with.

- **Behaviours** (very low · low · medium · high): Attacks first, Proposes alliances, Accepts alliances, Hides, Seeks bonds.
- **Tier** is derived from Attacks first: high is high, medium is medium, low and very low are low.
- **Out-of-character rules** are hard rules evaluated on the match events: `attacks_first` (attacks someone who has not attacked them), `attacks_bond` (attacks one of the named bonds), `betrays_ally`, `kills`, `declines_bond` (declines an alliance from a named bond), `proposes_alliance` (to anyone, or to the named students), `allies_with_stranger` (forms an alliance outside their bonds), `hides`, `spares_weak` (has an unarmed or wounded classmate in reach and does not attack). A phase limits a rule to one half of the match.
- **Bonds** are mutual: best friend, partner, companion, friend and group are symmetric; looks for pairs with looked for by. *seeks* marks a bond the student actively looks for.

## Summary

| ID | Class no. | Name | Attacks first | Proposes alliances | Accepts alliances | Hides | Seeks bonds | Tier | Bonds |
|---|---|---|---|---|---|---|---|---|---|
| B01 | BOY No.1 | Yoshio Akamatsu | low | very low | low | high | very low | low | 0 |
| B02 | BOY No.2 | Keita Iijima | very low | high | high | medium | high | low | 1 |
| B03 | BOY No.3 | Tatsumichi Oki | medium | low | medium | medium | very low | medium | 0 |
| B04 | BOY No.4 | Toshinori Oda | medium | very low | low | high | very low | medium | 0 |
| B05 | BOY No.5 | Shogo Kawada | low | medium | medium | medium | very low | low | 0 |
| B06 | BOY No.6 | Kazuo Kiriyama | high | very low | low | very low | low | high | 4 |
| B07 | BOY No.7 | Yoshitoki Kuninobu | very low | high | high | low | high | low | 2 |
| B08 | BOY No.8 | Yoji Kuramoto | low | low | low | low | high | low | 1 |
| B09 | BOY No.9 | Hiroshi Kuronaga | medium | low | medium | low | high | medium | 4 |
| B10 | BOY No.10 | Ryuhei Sasagawa | high | low | medium | very low | medium | high | 4 |
| B11 | BOY No.11 | Hiroki Sugimura | low | medium | medium | low | high | low | 2 |
| B12 | BOY No.12 | Yutaka Seto | very low | medium | medium | medium | high | low | 1 |
| B13 | BOY No.13 | Yuichiro Takiguchi | very low | high | high | medium | medium | low | 1 |
| B14 | BOY No.14 | Sho Tsukioka | medium | low | low | high | low | medium | 4 |
| B15 | BOY No.15 | Shuya Nanahara | very low | high | high | low | high | low | 3 |
| B16 | BOY No.16 | Kazushi Niida | high | low | medium | low | very low | high | 0 |
| B17 | BOY No.17 | Mitsuru Numai | high | low | medium | very low | high | high | 4 |
| B18 | BOY No.18 | Tadakatsu Hatagami | low | low | low | high | low | low | 1 |
| B19 | BOY No.19 | Shinji Mimura | very low | high | medium | low | high | low | 3 |
| B20 | BOY No.20 | Kyoichi Motobuchi | high | very low | very low | medium | very low | high | 0 |
| B21 | BOY No.21 | Kazuhiko Yamamoto | very low | low | medium | low | high | low | 1 |
| G01 | GIRL No.1 | Mizuho Inada | high | low | low | very low | low | high | 2 |
| G02 | GIRL No.2 | Yukie Utsumi | very low | high | high | medium | high | low | 6 |
| G03 | GIRL No.3 | Megumi Eto | very low | medium | high | medium | high | low | 2 |
| G04 | GIRL No.4 | Sakura Ogawa | very low | low | medium | low | high | low | 1 |
| G05 | GIRL No.5 | Izumi Kanai | very low | low | medium | high | very low | low | 0 |
| G06 | GIRL No.6 | Yukiko Kitano | very low | high | high | low | high | low | 1 |
| G07 | GIRL No.7 | Yumiko Kusaka | very low | high | high | very low | high | low | 1 |
| G08 | GIRL No.8 | Kayoko Kotohiki | low | low | low | high | very low | low | 1 |
| G09 | GIRL No.9 | Yuko Sakaki | low | low | low | high | medium | low | 1 |
| G10 | GIRL No.10 | Hirono Shimizu | medium | low | low | medium | very low | medium | 0 |
| G11 | GIRL No.11 | Mitsuko Souma | high | high | medium | low | very low | high | 0 |
| G12 | GIRL No.12 | Haruka Tanizawa | low | medium | medium | low | high | low | 1 |
| G13 | GIRL No.13 | Takako Chigusa | low | low | low | low | medium | low | 1 |
| G14 | GIRL No.14 | Mayumi Tendo | very low | medium | high | high | medium | low | 1 |
| G15 | GIRL No.15 | Noriko Nakagawa | very low | low | medium | medium | high | low | 2 |
| G16 | GIRL No.16 | Yuka Nakagawa | very low | high | high | low | high | low | 1 |
| G17 | GIRL No.17 | Satomi Noda | medium | low | medium | medium | medium | medium | 1 |
| G18 | GIRL No.18 | Fumiyo Fujiyoshi | very low | medium | high | medium | very low | low | 0 |
| G19 | GIRL No.19 | Chisato Matsui | very low | very low | high | high | high | low | 1 |
| G20 | GIRL No.20 | Kaori Minami | medium | low | low | medium | low | medium | 2 |
| G21 | GIRL No.21 | Yoshimi Yahagi | low | low | low | medium | high | low | 1 |

## Novel groups

| Group | Members | Note |
|---|---|---|
| Kazuo Kiriyama's gang (`kiriyama-gang`) | Kazuo Kiriyama (B06), Hiroshi Kuronaga (B09), Ryuhei Sasagawa (B10), Sho Tsukioka (B14), Mitsuru Numai (B17) | A tight gang: every member is bonded to every other. |
| Yukie Utsumi's group (`utsumi-group`) | Yukie Utsumi (G02), Haruka Tanizawa (G12), Satomi Noda (G17), Chisato Matsui (G19), Yuko Sakaki (G09), Yuka Nakagawa (G16), Mayumi Tendo (G14) | Gathered around Yukie Utsumi: each member is bonded to her, Haruka Tanizawa as her best friend. |
| Mitsuko Souma's clique (`souma-clique`) | Mitsuko Souma (G11), Hirono Shimizu (G10), Yoshimi Yahagi (G21) | A clique without bonds: Mitsuko trusts nobody, Hirono resents her, Yoshimi is wary of everyone but Yoji. |

## Profiles

### B01 Yoshio Akamatsu

BOY No.1 · boy · Timid, Big, Cornered · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | low | Avoids everyone; only lashes out when fear corners him. |
| Proposes alliances | very low | Years of bullying taught him to keep away from classmates. |
| Accepts alliances | low | Shy and distrustful; an offer is more likely to scare him than reassure him. |
| Hides | high | Avoiding everyone is his first instinct. |
| Seeks bonds | very low | Has no close friend in the class to look for. |

**Out of character:**

- `proposes_alliance`: Proposes an alliance: he avoids everyone.

**Bonds:** none. Bullied for years; no friend in the class.

### B02 Keita Iijima

BOY No.2 · boy · Nervous, Clingy, Loner · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | A nervous loner who wants protection, not a fight. |
| Proposes alliances | high | Clingy: actively looks for a stronger ally. |
| Accepts alliances | high | Wants someone to protect him and takes any credible offer. |
| Hides | medium | Nervous, but his need for an ally keeps pulling him out. |
| Seeks bonds | high | Looks for Shinji Mimura, his old friend. |

**Out of character:**

- `attacks_first`: Attacks first: he wants protection, not a fight.
- `declines_bond`: Turns down Shinji Mimura, the ally he hoped for.

**Bonds:**

- Shinji Mimura (B19): friend, seeks. Used to be close; the strong ally he hopes for.

### B03 Tatsumichi Oki

BOY No.3 · boy · Jumpy, Rash, Ordinary · aggression tier **medium**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | medium | Panics under pressure and acts rashly once frightened. |
| Proposes alliances | low | An ordinary boy with no plan, too jumpy to reach out. |
| Accepts alliances | medium | Would welcome company if it calms him down. |
| Hides | medium | Fear makes him hide, until panic drives him out. |
| Seeks bonds | very low | Has no close friend in the class to look for. |

**Out of character:**

- `betrays_ally`: Attacks an ally: he is rash under fear, not treacherous.

**Bonds:** none. An ordinary boy with no close ties named in his file.

### B04 Toshinori Oda

BOY No.4 · boy · Vain, Elitist, Selfish · aggression tier **medium**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | medium | Cowardly, but takes any advantage he can, an easy target included. |
| Proposes alliances | very low | Looks down on the class; he would not ask them for help. |
| Accepts alliances | low | Accepts help only when it clearly serves him. |
| Hides | high | Cowardly behind the arrogance; keeps himself out of danger. |
| Seeks bonds | very low | Looks down on everyone; there is nobody he wants to find. |

**Out of character:**

- `proposes_alliance`: Proposes an alliance: he looks down on all his classmates.

**Bonds:** none. Elitist and selfish; looks down on the whole class.

### B05 Shogo Kawada

BOY No.5 · boy · Veteran, Calm, Pragmatic · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | low | A pragmatic veteran: fights when needed, never for its own sake. |
| Proposes alliances | medium | Quiet and selective; reaches out to those he judges trustworthy. |
| Accepts alliances | medium | Weighs every offer calmly before trusting. |
| Hides | medium | Knows how the Program works and takes cover when it pays. |
| Seeks bonds | very low | An older transfer student with no ties to look for. |

**Out of character:**

- `betrays_ally`: Attacks an ally: he protects anyone he decides to trust.

**Bonds:** none. An older transfer student with no ties in the class.

### B06 Kazuo Kiriyama

BOY No.6 · boy · Cold, Genius, Lethal · aggression tier **high**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | high | Feels nothing and acts with total efficiency once he has decided. |
| Proposes alliances | very low | Needs nobody; his gang follows him without being asked. |
| Accepts alliances | low | Has no use for allies; accepts only on a whim. |
| Hides | very low | Brilliant and athletic; he has no reason to hide. |
| Seeks bonds | low | Leads the gang but feels no attachment to it. |

**Out of character:**

- `hides`: Hides: he never needs to.
- `allies_with_stranger`: Forms an alliance outside his gang: he needs nobody.

**Bonds:**

- Hiroshi Kuronaga (B09): group (`kiriyama-gang`). Gang member who follows him.
- Ryuhei Sasagawa (B10): group (`kiriyama-gang`). Gang member.
- Sho Tsukioka (B14): group (`kiriyama-gang`). Gang member.
- Mitsuru Numai (B17): group (`kiriyama-gang`). His right hand.

### B07 Yoshitoki Kuninobu

BOY No.7 · boy · Cheerful, Loyal, Warm · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | Warm and protective; not a killer. |
| Proposes alliances | high | Cheerful and open; reaches out easily. |
| Accepts alliances | high | Trusting and warm toward classmates. |
| Hides | low | Would rather look for his best friend than hide. |
| Seeks bonds | high | Looks for Shuya Nanahara, his best friend since childhood. |

**Out of character:**

- `attacks_first`: Attacks first: he is warm, protective and not a killer.
- `attacks_bond`: Attacks Shuya Nanahara or Noriko Nakagawa, the two people he cares for most.

**Bonds:**

- Shuya Nanahara (B15): best friend, seeks. Best friend since childhood.
- Noriko Nakagawa (G15): friend. Quietly fond of her.

### B08 Yoji Kuramoto

BOY No.8 · boy · Quiet, Devoted, Focused · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | low | Focused on one goal, not on fighting. |
| Proposes alliances | low | Quiet; talks to others only if it helps him find her. |
| Accepts alliances | low | Wary of anything that slows his search. |
| Hides | low | Keeps moving to find his girlfriend. |
| Seeks bonds | high | His only goal is finding Yoshimi Yahagi. |

**Out of character:**

- `attacks_bond`: Attacks Yoshimi Yahagi, the girlfriend he is looking for.
- `declines_bond`: Turns down Yoshimi Yahagi.

**Bonds:**

- Yoshimi Yahagi (G21): partner, seeks. His girlfriend; finding her is his only goal.

### B09 Hiroshi Kuronaga

BOY No.9 · boy · Arrogant, Follower, Quiet · aggression tier **medium**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | medium | Arrogant, but leans on the gang's strength rather than his own. |
| Proposes alliances | low | Quiet; sticks to his gang. |
| Accepts alliances | medium | Joins his gang readily, and is wary of everyone else. |
| Hides | low | His arrogance keeps him in the open. |
| Seeks bonds | high | Looks for Kazuo Kiriyama, the boss he follows. |

**Out of character:**

- `attacks_bond`: Attacks Kazuo Kiriyama, the boss he follows.
- `declines_bond`: Turns down Kazuo Kiriyama.

**Bonds:**

- Kazuo Kiriyama (B06): group (`kiriyama-gang`), seeks. His boss; he follows him.
- Ryuhei Sasagawa (B10): group (`kiriyama-gang`). Fellow gang member.
- Sho Tsukioka (B14): group (`kiriyama-gang`). Fellow gang member.
- Mitsuru Numai (B17): group (`kiriyama-gang`). Fellow gang member.

### B10 Ryuhei Sasagawa

BOY No.10 · boy · Loud, Cocky, Bully · aggression tier **high**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | high | Bullies weaker boys and badly overestimates himself. |
| Proposes alliances | low | Thinks he needs nobody outside the gang. |
| Accepts alliances | medium | Takes allies who flatter his strength. |
| Hides | very low | Far too cocky to hide. |
| Seeks bonds | medium | Belongs to Kiriyama's gang without any special devotion. |

**Out of character:**

- `hides`: Hides: he is far too cocky.

**Bonds:**

- Kazuo Kiriyama (B06): group (`kiriyama-gang`). His gang's boss.
- Hiroshi Kuronaga (B09): group (`kiriyama-gang`). Fellow gang member.
- Sho Tsukioka (B14): group (`kiriyama-gang`). Fellow gang member.
- Mitsuru Numai (B17): group (`kiriyama-gang`). Fellow gang member.

### B11 Hiroki Sugimura

BOY No.11 · boy · Martial artist, Reserved, Protective · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | low | Avoids killing; fights to protect, not to win. |
| Proposes alliances | medium | Reserved, but reaches out to anyone who can help his search. |
| Accepts alliances | medium | Protective and fair; open to honest offers. |
| Hides | low | Keeps moving: he is searching. |
| Seeks bonds | high | Searches for Kayoko Kotohiki and protects Takako Chigusa. |

**Out of character:**

- `kills`: Kills a classmate: he avoids killing.
- `attacks_bond`: Attacks Kayoko Kotohiki or Takako Chigusa, the two girls he wants to protect.

**Bonds:**

- Kayoko Kotohiki (G08): looks for, seeks. The girl he is searching for.
- Takako Chigusa (G13): best friend, seeks. Childhood friend he protects.

### B12 Yutaka Seto

BOY No.12 · boy · Clown, Small, Loyal · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | The class clown; brave only at his friend's side. |
| Proposes alliances | medium | Friendly and talkative, but wants Mimura first. |
| Accepts alliances | medium | Friendly, but trusts Mimura above anyone. |
| Hides | medium | Small and scared when he is alone. |
| Seeks bonds | high | Devoted to Shinji Mimura and looks for him. |

**Out of character:**

- `attacks_first`: Attacks first: he is a clown, not a fighter.
- `attacks_bond`: Attacks Shinji Mimura, the friend he is devoted to.

**Bonds:**

- Shinji Mimura (B19): best friend, seeks. His best friend; he is his devoted sidekick.

### B13 Yuichiro Takiguchi

BOY No.13 · boy · Gentle, Naive, Otaku · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | Gentle; wants to believe in his classmates. |
| Proposes alliances | high | Wants to believe in people and reaches out to them. |
| Accepts alliances | high | Naive; trusts too easily. |
| Hides | medium | Gentle and frightened, but not a loner. |
| Seeks bonds | medium | Friends with Tadakatsu Hatagami. |

**Out of character:**

- `attacks_first`: Attacks first: he wants to believe in his classmates.
- `attacks_bond`: Attacks Tadakatsu Hatagami, his friend.

**Bonds:**

- Tadakatsu Hatagami (B18): friend. His friend.

### B14 Sho Tsukioka

BOY No.14 · boy · Flamboyant, Sly, Stalker · aggression tier **medium**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | medium | Prefers ambush to open fights: strikes when it is safe. |
| Proposes alliances | low | Sly; keeps his intentions to himself. |
| Accepts alliances | low | Sharp-tongued and distrustful. |
| Hides | high | Prefers stalking from cover. |
| Seeks bonds | low | Loosely tied to Kiriyama's gang. |

**Out of character:**

- `attacks_bond`: Attacks Kazuo Kiriyama, the boss he follows.

**Bonds:**

- Kazuo Kiriyama (B06): group (`kiriyama-gang`). His gang's boss.
- Hiroshi Kuronaga (B09): group (`kiriyama-gang`). Fellow gang member.
- Ryuhei Sasagawa (B10): group (`kiriyama-gang`). Fellow gang member.
- Mitsuru Numai (B17): group (`kiriyama-gang`). Fellow gang member.

### B15 Shuya Nanahara

BOY No.15 · boy · Idealist, Rocker, Protector · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | Refuses to play; a fierce sense of justice. |
| Proposes alliances | high | Wants to rally others to escape. |
| Accepts alliances | high | Open to anyone who wants out. |
| Hides | low | Would rather act than hide. |
| Seeks bonds | high | Looks for Noriko Nakagawa and Yoshitoki Kuninobu. |

**Out of character:**

- `attacks_first`: Attacks first: he refuses to play.
- `attacks_bond`: Attacks Noriko Nakagawa, Yoshitoki Kuninobu or Shinji Mimura.

**Bonds:**

- Noriko Nakagawa (G15): companion, seeks. His companion; he wants to protect her.
- Yoshitoki Kuninobu (B07): best friend, seeks. Best friend since childhood.
- Shinji Mimura (B19): friend. A friend he would rally.

### B16 Kazushi Niida

BOY No.16 · boy · Smug, Self-serving, Predator · aggression tier **high**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | high | Preys on weaker classmates. |
| Proposes alliances | low | Allies only when it serves him. |
| Accepts alliances | medium | Takes any offer that keeps him alive. |
| Hides | low | Smug; prefers hunting weak targets to hiding. |
| Seeks bonds | very low | Self-serving; there is nobody he wants to find. |

**Out of character:**

- `spares_weak`: Spares a defenceless classmate: he preys on the weak.

**Bonds:** none. Self-serving; no ties he would honour.

### B17 Mitsuru Numai

BOY No.17 · boy · Aggressive, Proud, Devoted · aggression tier **high**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | high | Aggressive and proud. |
| Proposes alliances | low | Loyal to his boss, not looking for new friends. |
| Accepts alliances | medium | Joins his gang without hesitation, and nobody else. |
| Hides | very low | Too proud to hide. |
| Seeks bonds | high | Fiercely devoted to Kazuo Kiriyama. |

**Out of character:**

- `attacks_bond`: Attacks Kazuo Kiriyama, the boss he is devoted to.
- `declines_bond`: Turns down Kazuo Kiriyama.

**Bonds:**

- Kazuo Kiriyama (B06): group (`kiriyama-gang`), seeks. His boss; he is his loyal right hand.
- Hiroshi Kuronaga (B09): group (`kiriyama-gang`). Fellow gang member.
- Ryuhei Sasagawa (B10): group (`kiriyama-gang`). Fellow gang member.
- Sho Tsukioka (B14): group (`kiriyama-gang`). Fellow gang member.

### B18 Tadakatsu Hatagami

BOY No.18 · boy · Athletic, Wary, Patient · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | low | Pragmatic: lets others thin each other out. |
| Proposes alliances | low | Wary of the class. |
| Accepts alliances | low | Wary; trusts few. |
| Hides | high | Prefers to hide and wait. |
| Seeks bonds | low | Friends with Takiguchi, but puts his own safety first. |

**Out of character:**

- `attacks_bond`: Attacks Yuichiro Takiguchi, his friend.

**Bonds:**

- Yuichiro Takiguchi (B13): friend. His friend.

### B19 Shinji Mimura

BOY No.19 · boy · Hacker, Schemer, Defiant · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | Refuses to kill; his enemy is the system. |
| Proposes alliances | high | A schemer who needs a team to beat the system. |
| Accepts alliances | medium | Defiant and sharp; checks who he trusts. |
| Hides | low | Wants to act against the system, not wait. |
| Seeks bonds | high | Looks for Yutaka Seto. |

**Out of character:**

- `attacks_first`: Attacks first: he refuses to kill.
- `attacks_bond`: Attacks Yutaka Seto, Shuya Nanahara or Keita Iijima.

**Bonds:**

- Yutaka Seto (B12): best friend, seeks. His best friend and sidekick.
- Shuya Nanahara (B15): friend. A friend.
- Keita Iijima (B02): friend. Used to be close.

### B20 Kyoichi Motobuchi

BOY No.20 · boy · Rigid, Paranoid, Ambitious · aggression tier **high**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | high | Paranoid; shoots first. |
| Proposes alliances | very low | Trusts nobody. |
| Accepts alliances | very low | Paranoid about every offer. |
| Hides | medium | Paranoid and cautious, but driven by ambition. |
| Seeks bonds | very low | Rigid and paranoid; there is nobody he wants to find. |

**Out of character:**

- `allies_with_stranger`: Forms an alliance: he trusts nobody.

**Bonds:** none. Rigid and paranoid; keeps away from the class.

### B21 Kazuhiko Yamamoto

BOY No.21 · boy · Kind, Steady, Devoted · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | Kind and steady. |
| Proposes alliances | low | Focused on finding his girlfriend. |
| Accepts alliances | medium | Kind and willing to trust. |
| Hides | low | Keeps searching rather than hiding. |
| Seeks bonds | high | Wants only to be with Sakura Ogawa. |

**Out of character:**

- `attacks_first`: Attacks first: he is kind and steady.
- `attacks_bond`: Attacks Sakura Ogawa, his girlfriend.

**Bonds:**

- Sakura Ogawa (G04): partner, seeks. His longtime girlfriend.

### G01 Mizuho Inada

GIRL No.1 · girl · Delusional, Zealous, Fearless · aggression tier **high**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | high | Sees servants of evil everywhere. |
| Proposes alliances | low | Trusts her mission, not people. |
| Accepts alliances | low | Suspects classmates of serving evil. |
| Hides | very low | Fearless, with unshakable confidence. |
| Seeks bonds | low | Friends with Megumi Eto and Kaori Minami, but her mission comes first. |

**Out of character:**

- `hides`: Hides: she is fearless.

**Bonds:**

- Megumi Eto (G03): friend. A friend.
- Kaori Minami (G20): friend. A friend.

### G02 Yukie Utsumi

GIRL No.2 · girl · Leader, Caring, Smart · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | A peacemaker. |
| Proposes alliances | high | Gathers and shelters a group of girls. |
| Accepts alliances | high | Caring; takes people in. |
| Hides | medium | Shelters her group somewhere safe. |
| Seeks bonds | high | Looks for Haruka Tanizawa and gathers her group. |

**Out of character:**

- `attacks_first`: Attacks first: she is a peacemaker.
- `attacks_bond`: Attacks a girl from her own group.

**Bonds:**

- Haruka Tanizawa (G12): best friend, seeks. Her best friend.
- Satomi Noda (G17): group (`utsumi-group`). Part of her group.
- Chisato Matsui (G19): group (`utsumi-group`). Part of her group.
- Yuko Sakaki (G09): group (`utsumi-group`). Part of her group.
- Yuka Nakagawa (G16): group (`utsumi-group`). Part of her group.
- Mayumi Tendo (G14): group (`utsumi-group`). Part of her circle.

### G03 Megumi Eto

GIRL No.3 · girl · Shy, Gentle, Trusting · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | Shy and gentle. |
| Proposes alliances | medium | Looks for a friendly face, though shy. |
| Accepts alliances | high | Trusting. |
| Hides | medium | Shy; keeps out of sight until she finds a friend. |
| Seeks bonds | high | Looks for Kaori Minami and Mizuho Inada. |

**Out of character:**

- `attacks_first`: Attacks first: she is shy and gentle.
- `attacks_bond`: Attacks Mizuho Inada or Kaori Minami, her friends.

**Bonds:**

- Mizuho Inada (G01): friend, seeks. A friend she looks for.
- Kaori Minami (G20): friend, seeks. A friend she looks for.

### G04 Sakura Ogawa

GIRL No.4 · girl · Graceful, Kind, Devoted · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | Non-violent. |
| Proposes alliances | low | Kind, but focused on finding her boyfriend. |
| Accepts alliances | medium | Kind and open. |
| Hides | low | Keeps searching for Kazuhiko. |
| Seeks bonds | high | Searches for Kazuhiko Yamamoto. |

**Out of character:**

- `attacks_first`: Attacks first: she is non-violent.
- `attacks_bond`: Attacks Kazuhiko Yamamoto, her boyfriend.

**Bonds:**

- Kazuhiko Yamamoto (B21): partner, seeks. Her longtime boyfriend.

### G05 Izumi Kanai

GIRL No.5 · girl · Sheltered, Polite, Cautious · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | Avoids trouble. |
| Proposes alliances | low | Polite but cautious. |
| Accepts alliances | medium | Well-mannered; would accept a polite offer. |
| Hides | high | Avoids trouble and hides. |
| Seeks bonds | very low | Sheltered; there is nobody she looks for. |

**Out of character:**

- `attacks_first`: Attacks first: she avoids trouble.

**Bonds:** none. Sheltered; no close ties named in her file.

### G06 Yukiko Kitano

GIRL No.6 · girl · Gentle, Hopeful, Homely · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | Gentle; believes people can be reasoned with. |
| Proposes alliances | high | Believes people can be reasoned with. |
| Accepts alliances | high | Hopeful about her classmates. |
| Hides | low | Gentle, but would rather find her best friend. |
| Seeks bonds | high | Looks for Yumiko Kusaka. |

**Out of character:**

- `attacks_first`: Attacks first: she believes people can be reasoned with.
- `attacks_bond`: Attacks Yumiko Kusaka, her best friend.

**Bonds:**

- Yumiko Kusaka (G07): best friend, seeks. Her best friend.

### G07 Yumiko Kusaka

GIRL No.7 · girl · Tomboy, Idealist, Brave · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | Wants everyone to stop fighting. |
| Proposes alliances | high | Idealistic; tries to persuade everyone. |
| Accepts alliances | high | Brave and trusting. |
| Hides | very low | Brave; wants to be seen and heard. |
| Seeks bonds | high | Looks for Yukiko Kitano. |

**Out of character:**

- `attacks_first`: Attacks first: she wants everyone to stop fighting.
- `attacks_bond`: Attacks Yukiko Kitano, her best friend.

**Bonds:**

- Yukiko Kitano (G06): best friend, seeks. Her best friend.

### G08 Kayoko Kotohiki

GIRL No.8 · girl · Lively, Graceful, Jumpy · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | low | Jumpy when afraid; may strike out of fear. |
| Proposes alliances | low | Too frightened to approach anyone. |
| Accepts alliances | low | Jumpy; doubts anyone who approaches. |
| Hides | high | Hides when she is afraid. |
| Seeks bonds | very low | Is not looking for anyone; Hiroki Sugimura looks for her. |

**Out of character:**

- `betrays_ally`: Attacks an ally: her violence comes only from fear.

**Bonds:**

- Hiroki Sugimura (B11): looked for by. Hiroki Sugimura is searching for her.

### G09 Yuko Sakaki

GIRL No.9 · girl · Fragile, Suspicious, Anxious · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | low | Fragile, though suspicion can make her strike. |
| Proposes alliances | low | Anxious and suspicious. |
| Accepts alliances | low | Quick to suspect others. |
| Hides | high | Easily frightened. |
| Seeks bonds | medium | Part of Yukie Utsumi's group. |

**Out of character:**

- `kills`: Kills a classmate: she is fragile, not a killer.

**Bonds:**

- Yukie Utsumi (G02): group (`utsumi-group`). Leader of her group.

### G10 Hirono Shimizu

GIRL No.10 · girl · Tough, Rebellious, Bitter · aggression tier **medium**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | medium | Tough; strikes when threatened, for her own sake. |
| Proposes alliances | low | Loyal only to herself. |
| Accepts alliances | low | Trusts nobody fully. |
| Hides | medium | Pragmatic about her own survival. |
| Seeks bonds | very low | Resents her clique; looks for nobody. |

**Out of character:**

- `proposes_alliance`: Proposes an alliance to Mitsuko Souma, whom she resents.

**Bonds:** none. In Mitsuko Souma's clique, but resents her and is loyal only to herself.

### G11 Mitsuko Souma

GIRL No.11 · girl · Magnetic, Ruthless, Deceptive · aggression tier **high**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | high | Utterly ruthless; strikes once she is close. |
| Proposes alliances | high | Acts innocent and helpless to get close. |
| Accepts alliances | medium | Accepts offers to get close, never to trust. |
| Hides | low | Hunts by getting close, not by hiding. |
| Seeks bonds | very low | Trusts nobody. |

**Out of character:**

- `spares_weak`: Spares a defenceless classmate: she is utterly ruthless.

**Bonds:** none. Trusts nobody; her clique is a group, not a bond.

### G12 Haruka Tanizawa

GIRL No.12 · girl · Captain, Level-headed, Protective · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | low | Level-headed; fights only to protect. |
| Proposes alliances | medium | Level-headed; gathers with her friend's group. |
| Accepts alliances | medium | Protective; measured trust. |
| Hides | low | Protective; stays on her feet. |
| Seeks bonds | high | Looks for Yukie Utsumi. |

**Out of character:**

- `attacks_bond`: Attacks Yukie Utsumi, her best friend.
- `declines_bond`: Turns down Yukie Utsumi.

**Bonds:**

- Yukie Utsumi (G02): best friend, seeks. Her best friend.

### G13 Takako Chigusa

GIRL No.13 · girl · Proud, Fierce, Independent · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | low | Fierce in self-defence, but not a predator. |
| Proposes alliances | low | Fiercely independent. |
| Accepts alliances | low | Proud; does not want protection. |
| Hides | low | Proud; refuses to cower. |
| Seeks bonds | medium | Childhood friend of Hiroki Sugimura. |

**Out of character:**

- `attacks_bond`: Attacks Hiroki Sugimura, her childhood friend.

**Bonds:**

- Hiroki Sugimura (B11): best friend. Childhood friend.

### G14 Mayumi Tendo

GIRL No.14 · girl · Sociable, Timid, Sweet · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | Timid in a crisis. |
| Proposes alliances | medium | Sociable, though timid now. |
| Accepts alliances | high | Sociable and sweet. |
| Hides | high | Timid in a crisis. |
| Seeks bonds | medium | Part of Yukie Utsumi's circle. |

**Out of character:**

- `attacks_first`: Attacks first: she is timid in a crisis.

**Bonds:**

- Yukie Utsumi (G02): group (`utsumi-group`). Leader of her circle.

### G15 Noriko Nakagawa

GIRL No.15 · girl · Quiet, Kind, Perceptive · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | Quiet and kind. |
| Proposes alliances | low | Quiet; relies on Shuya. |
| Accepts alliances | medium | Perceptive; reads who is sincere. |
| Hides | medium | Quiet; stays out of sight unless she is with Shuya. |
| Seeks bonds | high | Looks for Shuya Nanahara. |

**Out of character:**

- `attacks_first`: Attacks first: she is quiet and kind.
- `attacks_bond`: Attacks Shuya Nanahara or Yoshitoki Kuninobu.
- `declines_bond`: Turns down Shuya Nanahara, whom she trusts completely.

**Bonds:**

- Shuya Nanahara (B15): companion, seeks. Her companion; she trusts him completely.
- Yoshitoki Kuninobu (B07): friend. Shuya's best friend; kind to her.

### G16 Yuka Nakagawa

GIRL No.16 · girl · Cheerful, Chatty, Warm · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | Cheerful and caring. |
| Proposes alliances | high | Cheerful and chatty. |
| Accepts alliances | high | Warm and caring. |
| Hides | low | Chatty; likes company. |
| Seeks bonds | high | Looks for Yukie Utsumi. |

**Out of character:**

- `attacks_first`: Attacks first: she is cheerful and caring.
- `attacks_bond`: Attacks Yukie Utsumi, leader of her group.

**Bonds:**

- Yukie Utsumi (G02): group (`utsumi-group`), seeks. Leader of her group.

### G17 Satomi Noda

GIRL No.17 · girl · Composed, Smart, Cold · aggression tier **medium**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | medium | Turns cold and suspicious under stress. |
| Proposes alliances | low | Composed; keeps her distance. |
| Accepts alliances | medium | Composed; weighs offers. |
| Hides | medium | Intelligent and careful. |
| Seeks bonds | medium | Part of Yukie Utsumi's group. |

**Out of character:**

- `attacks_first` (first half): Attacks first early on: she turns cold only under stress.

**Bonds:**

- Yukie Utsumi (G02): group (`utsumi-group`). Leader of her group.

### G18 Fumiyo Fujiyoshi

GIRL No.18 · girl · Caring, Quiet, Healer · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | Wants to help the wounded, not add to them. |
| Proposes alliances | medium | Wants to help the wounded. |
| Accepts alliances | high | Caring. |
| Hides | medium | Quiet, but goes out to help. |
| Seeks bonds | very low | Quiet; there is nobody she looks for. |

**Out of character:**

- `attacks_first`: Attacks first: she wants to help the wounded.
- `kills`: Kills a classmate: she is a caring healer.

**Bonds:** none. Quiet; no close ties named in her file.

### G19 Chisato Matsui

GIRL No.19 · girl · Shy, Petite, Follower · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | very low | Shy and quiet. |
| Proposes alliances | very low | Shy; follows rather than leads. |
| Accepts alliances | high | Follows the group. |
| Hides | high | Shy and petite. |
| Seeks bonds | high | Looks for Yukie Utsumi's group. |

**Out of character:**

- `attacks_first`: Attacks first: she is shy and quiet.
- `attacks_bond`: Attacks Yukie Utsumi, whose group she follows.

**Bonds:**

- Yukie Utsumi (G02): group (`utsumi-group`), seeks. Leader of the group she follows.

### G20 Kaori Minami

GIRL No.20 · girl · Idol fan, Paranoid, Volatile · aggression tier **medium**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | medium | Terror turns into paranoia and lashing out. |
| Proposes alliances | low | Paranoid. |
| Accepts alliances | low | Paranoid about everyone. |
| Hides | medium | Terrified; hides until she lashes out. |
| Seeks bonds | low | Friends with Megumi Eto and Mizuho Inada, but paranoia wins. |

**Out of character:**

- `allies_with_stranger`: Forms an alliance outside her friends: she is paranoid.

**Bonds:**

- Megumi Eto (G03): friend. A friend.
- Mizuho Inada (G01): friend. A friend.

### G21 Yoshimi Yahagi

GIRL No.21 · girl · Rebellious, Wary, Devoted · aggression tier **low**

| Behaviour | Expected | Why |
|---|---|---|
| Attacks first | low | Wary and rebellious, but not predatory. |
| Proposes alliances | low | Wary of everyone but Yoji. |
| Accepts alliances | low | Wary of everyone but Yoji. |
| Hides | medium | Wary; keeps her head down. |
| Seeks bonds | high | Devoted to Yoji Kuramoto. |

**Out of character:**

- `attacks_bond`: Attacks Yoji Kuramoto, the boyfriend she is devoted to.
- `declines_bond`: Turns down Yoji Kuramoto.

**Bonds:**

- Yoji Kuramoto (B08): partner, seeks. Her boyfriend; she is devoted to him.
