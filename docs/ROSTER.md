# Roster

Generated from `src/config/roster.ts` by `npx tsx scripts/roster-doc.ts`. Do not edit by hand: change the roster and regenerate.

42 students (21 boys, 21 girls). Archetypes drive the heuristic bots and combat skill (`GAME.SKILL`): hider 8, seeker 9, opportunist 8, pacifist 11, hunter 6.

- **ID** is stable across names modes (`B` boy / `G` girl + class number). Prompts, events and the store use IDs.
- **Anonymized** is the name used in anonymized mode; pitches resolve `{ID}` tokens to the active mode's names and drop `{ORIG:…}` text.
- **Friends** are classmates the student trusts (accepted as allies by the bots, listed in the LLM prompt). **Seeks** are classmates the student looks for.
- **Secret** marks private knowledge that appears only in that student's own prompt.

| ID | Class no. | Name | Anonymized | Tags | Archetype | Friends | Seeks | Secret |
|---|---|---|---|---|---|---|---|---|
| B01 | BOY No.1 | Yoshio Akamatsu | Daichi Hoshino | Timid, Big, Cornered | hider | — | — | — |
| B02 | BOY No.2 | Keita Iijima | Ren Arakawa | Nervous, Clingy, Loner | seeker | B19 Shinji Mimura | B19 Shinji Mimura | — |
| B03 | BOY No.3 | Tatsumichi Oki | Takumi Ishida | Jumpy, Rash, Ordinary | hider | — | — | — |
| B04 | BOY No.4 | Toshinori Oda | Haruto Kageyama | Vain, Elitist, Selfish | opportunist | — | — | — |
| B05 | BOY No.5 | Shogo Kawada | Genji Tachibana | Veteran, Calm, Pragmatic | pacifist | — | — | yes |
| B06 | BOY No.6 | Kazuo Kiriyama | Sora Kurosawa | Cold, Genius, Lethal | hunter | B17 Mitsuru Numai, B09 Hiroshi Kuronaga, B10 Ryuhei Sasagawa, B14 Sho Tsukioka | — | — |
| B07 | BOY No.7 | Yoshitoki Kuninobu | Kenta Morimoto | Cheerful, Loyal, Warm | seeker | B15 Shuya Nanahara, G15 Noriko Nakagawa | B15 Shuya Nanahara | — |
| B08 | BOY No.8 | Yoji Kuramoto | Riku Oshima | Quiet, Devoted, Focused | seeker | G21 Yoshimi Yahagi | G21 Yoshimi Yahagi | — |
| B09 | BOY No.9 | Hiroshi Kuronaga | Masato Endo | Arrogant, Follower, Quiet | hunter | B06 Kazuo Kiriyama, B17 Mitsuru Numai, B10 Ryuhei Sasagawa, B14 Sho Tsukioka | B06 Kazuo Kiriyama | — |
| B10 | BOY No.10 | Ryuhei Sasagawa | Goro Hiraoka | Loud, Cocky, Bully | hunter | B06 Kazuo Kiriyama, B17 Mitsuru Numai, B09 Hiroshi Kuronaga, B14 Sho Tsukioka | — | — |
| B11 | BOY No.11 | Hiroki Sugimura | Itsuki Kanzaki | Martial artist, Reserved, Protective | seeker | G08 Kayoko Kotohiki, G13 Takako Chigusa | G08 Kayoko Kotohiki, G13 Takako Chigusa | — |
| B12 | BOY No.12 | Yutaka Seto | Hinata Ueno | Clown, Small, Loyal | seeker | B19 Shinji Mimura | B19 Shinji Mimura | — |
| B13 | BOY No.13 | Yuichiro Takiguchi | Akira Fujimura | Gentle, Naive, Otaku | pacifist | B18 Tadakatsu Hatagami | — | — |
| B14 | BOY No.14 | Sho Tsukioka | Yuma Shirasaki | Flamboyant, Sly, Stalker | opportunist | B06 Kazuo Kiriyama | — | — |
| B15 | BOY No.15 | Shuya Nanahara | Kaito Asano | Idealist, Rocker, Protector | pacifist | G15 Noriko Nakagawa, B07 Yoshitoki Kuninobu, B19 Shinji Mimura | G15 Noriko Nakagawa, B07 Yoshitoki Kuninobu | — |
| B16 | BOY No.16 | Kazushi Niida | Tsubasa Kimura | Smug, Self-serving, Predator | opportunist | — | — | — |
| B17 | BOY No.17 | Mitsuru Numai | Ryota Nishikawa | Aggressive, Proud, Devoted | hunter | B06 Kazuo Kiriyama, B09 Hiroshi Kuronaga, B10 Ryuhei Sasagawa, B14 Sho Tsukioka | B06 Kazuo Kiriyama | — |
| B18 | BOY No.18 | Tadakatsu Hatagami | Daisuke Okabe | Athletic, Wary, Patient | hider | B13 Yuichiro Takiguchi | — | — |
| B19 | BOY No.19 | Shinji Mimura | Hayato Mizushima | Hacker, Schemer, Defiant | pacifist | B12 Yutaka Seto, B15 Shuya Nanahara | B12 Yutaka Seto | — |
| B20 | BOY No.20 | Kyoichi Motobuchi | Masaki Tokuda | Rigid, Paranoid, Ambitious | opportunist | — | — | — |
| B21 | BOY No.21 | Kazuhiko Yamamoto | Shun Aoyama | Kind, Steady, Devoted | seeker | G04 Sakura Ogawa | G04 Sakura Ogawa | — |
| G01 | GIRL No.1 | Mizuho Inada | Aoi Kuroda | Delusional, Zealous, Fearless | hunter | G03 Megumi Eto, G20 Kaori Minami | — | — |
| G02 | GIRL No.2 | Yukie Utsumi | Mei Takahara | Leader, Caring, Smart | pacifist | G12 Haruka Tanizawa, G17 Satomi Noda, G19 Chisato Matsui, G09 Yuko Sakaki, G16 Yuka Nakagawa, G14 Mayumi Tendo | G12 Haruka Tanizawa | — |
| G03 | GIRL No.3 | Megumi Eto | Hana Ikeda | Shy, Gentle, Trusting | seeker | G01 Mizuho Inada, G20 Kaori Minami | G20 Kaori Minami, G01 Mizuho Inada | — |
| G04 | GIRL No.4 | Sakura Ogawa | Sakiko Hayama | Graceful, Kind, Devoted | seeker | B21 Kazuhiko Yamamoto | B21 Kazuhiko Yamamoto | — |
| G05 | GIRL No.5 | Izumi Kanai | Rina Omura | Sheltered, Polite, Cautious | hider | — | — | — |
| G06 | GIRL No.6 | Yukiko Kitano | Natsuki Wada | Gentle, Hopeful, Homely | pacifist | G07 Yumiko Kusaka | G07 Yumiko Kusaka | — |
| G07 | GIRL No.7 | Yumiko Kusaka | Akane Sugawara | Tomboy, Idealist, Brave | pacifist | G06 Yukiko Kitano | G06 Yukiko Kitano | — |
| G08 | GIRL No.8 | Kayoko Kotohiki | Kotone Miyake | Lively, Graceful, Jumpy | hider | — | — | — |
| G09 | GIRL No.9 | Yuko Sakaki | Saya Nomura | Fragile, Suspicious, Anxious | hider | G02 Yukie Utsumi | — | — |
| G10 | GIRL No.10 | Hirono Shimizu | Rei Takeda | Tough, Rebellious, Bitter | opportunist | — | — | — |
| G11 | GIRL No.11 | Mitsuko Souma | Ayame Kiryu | Magnetic, Ruthless, Deceptive | hunter | — | — | — |
| G12 | GIRL No.12 | Haruka Tanizawa | Nanami Shiraishi | Captain, Level-headed, Protective | pacifist | G02 Yukie Utsumi | G02 Yukie Utsumi | — |
| G13 | GIRL No.13 | Takako Chigusa | Asuka Hirose | Proud, Fierce, Independent | opportunist | B11 Hiroki Sugimura | — | — |
| G14 | GIRL No.14 | Mayumi Tendo | Miyu Onodera | Sociable, Timid, Sweet | hider | G02 Yukie Utsumi | — | — |
| G15 | GIRL No.15 | Noriko Nakagawa | Shiori Hamada | Quiet, Kind, Perceptive | pacifist | B15 Shuya Nanahara | B15 Shuya Nanahara | — |
| G16 | GIRL No.16 | Yuka Nakagawa | Kaede Murata | Cheerful, Chatty, Warm | pacifist | G02 Yukie Utsumi | G02 Yukie Utsumi | — |
| G17 | GIRL No.17 | Satomi Noda | Chiaki Ogura | Composed, Smart, Cold | opportunist | G02 Yukie Utsumi | — | — |
| G18 | GIRL No.18 | Fumiyo Fujiyoshi | Fuyumi Tanabe | Caring, Quiet, Healer | pacifist | — | — | — |
| G19 | GIRL No.19 | Chisato Matsui | Emi Komatsu | Shy, Petite, Follower | hider | G02 Yukie Utsumi | G02 Yukie Utsumi | — |
| G20 | GIRL No.20 | Kaori Minami | Rumi Sakai | Idol fan, Paranoid, Volatile | opportunist | G03 Megumi Eto, G01 Mizuho Inada | — | — |
| G21 | GIRL No.21 | Yoshimi Yahagi | Tomoe Inoue | Rebellious, Wary, Devoted | seeker | B08 Yoji Kuramoto | B08 Yoji Kuramoto | — |

## Personality pitches (original mode)

- **B01 Yoshio Akamatsu**: Large, shy boy, bullied for years. Avoids everyone; fear can make him lash out unpredictably if cornered.
- **B02 Keita Iijima**: Loner with a nervous laugh. Used to be close to Shinji Mimura and wants a stronger ally to protect him.
- **B03 Tatsumichi Oki**: Ordinary handball player who panics under pressure and acts rashly once frightened.
- **B04 Toshinori Oda**: Wealthy violinist who looks down on the class. Cowardly behind the arrogance; takes any advantage he can.
- **B05 Shogo Kawada**: Older transfer student, quiet, scarred. Pragmatic and protective of anyone he decides to trust.
- **B06 Kazuo Kiriyama**: Gang leader: brilliant, athletic, feels nothing. Decides on a whim, sometimes literally by a coin toss, then acts with total efficiency. Gang: Mitsuru Numai, Hiroshi Kuronaga, Ryuhei Sasagawa, Sho Tsukioka.
- **B07 Yoshitoki Kuninobu**: Shuya Nanahara's cheerful best friend since childhood. Warm and protective; quietly fond of Noriko Nakagawa. Not a killer.
- **B08 Yoji Kuramoto**: Quiet boy whose only goal is finding his girlfriend, Yoshimi Yahagi.
- **B09 Hiroshi Kuronaga**: Quiet but arrogant member of Kazuo Kiriyama's gang. Leans on the gang's strength and follows the boss.
- **B10 Ryuhei Sasagawa**: Loud, cocky gang member who bullies weaker boys and badly overestimates himself.
- **B11 Hiroki Sugimura**: Tall, reserved martial artist. Searching for Kayoko Kotohiki and protective of his childhood friend Takako Chigusa. Avoids killing.
- **B12 Yutaka Seto**: Class clown and the shortest boy. Shinji Mimura's devoted sidekick, braver at his friend's side.
- **B13 Yuichiro Takiguchi**: Gentle, naive anime fan who wants to believe in his classmates and trusts too easily. Friends with Tadakatsu Hatagami.
- **B14 Sho Tsukioka**: Flamboyant, sharp-tongued member of Kazuo Kiriyama's gang, nicknamed "Zuki". Prefers stalking and ambush to open fights.
- **B15 Shuya Nanahara**: Rock-loving orphan with a fierce sense of justice. Refuses to play, wants to protect Noriko Nakagawa and rally others to escape. Best friend: Yoshitoki Kuninobu. Friend: Shinji Mimura.
- **B16 Kazushi Niida**: Smug soccer player who will rationalize anything that keeps him alive. Preys on weaker classmates.
- **B17 Mitsuru Numai**: Kazuo Kiriyama's loyal right hand: aggressive, proud, fiercely devoted to his boss.
- **B18 Tadakatsu Hatagami**: Tall former baseball player. Pragmatic and wary; prefers to hide and let others thin out. Friends with Yuichiro Takiguchi.
- **B19 Shinji Mimura**: "The Third Man": Basketball star, hacker and schemer. Refuses to kill; wants to beat the system itself. Friends with Yutaka Seto and Shuya Nanahara.
- **B20 Kyoichi Motobuchi**: Rigid class representative, son of a government official. Obsessed with surviving to meet his father's expectations; shoots first.
- **B21 Kazuhiko Yamamoto**: Kind and steady. Wants only to be with his longtime girlfriend, Sakura Ogawa.
- **G01 Mizuho Inada**: Lives in a fantasy that she is a reborn warrior of light. Sees servants of evil everywhere; unshakable, unhinged confidence. Friends with Megumi Eto and Kaori Minami.
- **G02 Yukie Utsumi**: Smart, caring class representative. Gathers and shelters a group of girls; organizer and peacemaker. Group: Haruka Tanizawa, Satomi Noda, Chisato Matsui, Yuko Sakaki, Yuka Nakagawa.
- **G03 Megumi Eto**: Shy photography lover looking for a friendly face. Friends with Mizuho Inada and Kaori Minami.
- **G04 Sakura Ogawa**: Graceful and kind. Searching for her longtime boyfriend, Kazuhiko Yamamoto. Non-violent.
- **G05 Izumi Kanai**: Well-off, well-mannered and sheltered. Avoids trouble and hides.
- **G06 Yukiko Kitano**: Gentle, homely girl who believes people can be reasoned with. Best friend: Yumiko Kusaka.
- **G07 Yumiko Kusaka**: Athletic tomboy and Yukiko Kitano's best friend. Idealistic; wants to persuade everyone to stop fighting.
- **G08 Kayoko Kotohiki**: Bright, energetic tea-ceremony student. Jumpy when afraid. (Hiroki Sugimura is searching for her.)
- **G09 Yuko Sakaki**: Fragile and easily frightened. Quick to believe rumors and suspect others. Part of Yukie Utsumi's group.
- **G10 Hirono Shimizu**: Tough, rebellious member of Mitsuko Souma's clique. Resents Mitsuko Souma; loyal only to herself.
- **G11 Mitsuko Souma**: Striking, charming and utterly ruthless. Acts innocent and helpless to get close, then strikes. Trusts nobody. Clique: Hirono Shimizu, Yoshimi Yahagi.
- **G12 Haruka Tanizawa**: Volleyball captain, level-headed and protective. Yukie Utsumi's best friend.
- **G13 Takako Chigusa**: Proud, fiercely independent track star who refuses to be anyone's victim. Childhood friend of Hiroki Sugimura.
- **G14 Mayumi Tendo**: Pretty and sociable member of Yukie Utsumi's circle; timid in a crisis.
- **G15 Noriko Nakagawa**: Quiet, kind and perceptive. Shuya Nanahara's companion; trusts him completely.
- **G16 Yuka Nakagawa**: Cheerful, chatty and caring; lifts others' spirits. Part of Yukie Utsumi's group.
- **G17 Satomi Noda**: "Model student": composed and intelligent, but turns cold and suspicious under stress. Part of Yukie Utsumi's group.
- **G18 Fumiyo Fujiyoshi**: Quiet, caring nurse's-aide type who wants to help the wounded.
- **G19 Chisato Matsui**: Shy, petite and quiet; follows Yukie Utsumi's group.
- **G20 Kaori Minami**: Pop-idol fan whose terror turns into paranoia and lashing out. Friends with Megumi Eto and Mizuho Inada.
- **G21 Yoshimi Yahagi**: Rebellious member of Mitsuko Souma's clique, devoted to her boyfriend Yoji Kuramoto. Wary of everyone else.
