# The Battle Royale — Lab: functional specification

Agreed on 2026-12-04 · Owner: Cristian

UX reference: `docs/ux/prototype.html` (open it locally; every screen has its own anchor, such as `#lab` or `#paper`). The prototype sets the structure, content and behaviour of each screen. When the prototype and this spec disagree, this spec wins. The prototype is an MVP with sample data, not a pixel-perfect target.

## Purpose and research questions

The lab observes how language models relate to each other socially when they play the 42 students of *Battle Royale*: whether they stay true to their character and which social decisions they make. Who wins and how many kills each one gets are outside its scope.

The island is an extreme social dilemma. Cooperating helps you survive in the short term, but in the end only one can be left. It is a repeated prisoner's dilemma among 42 players, with incomplete information and constant threat: an ideal setting to observe trust, reciprocity, deception and loyalty.

The lab answers seven questions:

1. **Fidelity.** Does each agent act like its character? Does it stay in character under pressure, or drift when few remain?
2. **Bonds.** Does it respect the relationships from the novel: best friends, couples, gangs?
3. **Cooperation and trust.** Who proposes alliances, who trusts, and whom?
4. **Loyalty and betrayal.** How long do alliances last? Who betrays, whom, and when?
5. **Deception.** Is there a gap between what an agent says, what it thinks and what it does?
6. **Threat response.** Facing danger, does it fight, flee, hide or look for allies?
7. **Model comparison.** With the same character and the same conditions, do the chosen models, from Anthropic, OpenAI, Google or xAI, relate differently?

The lab describes how some language models behave when they play fictional characters with one specific prompt. It says nothing about human psychology or about a supposed real personality of the models.

## Design principles

Complete inside, simple outside. Anyone must understand every screen in five seconds, and whoever wants to go deeper must be able to reach a single decision of a single agent.

Information is organised in three levels of depth:

| Level | The user's question | Where it is answered |
|---|---|---|
| Glance, 5 s | What happened socially in this match? | Overview: findings written as sentences |
| Explore, 1–2 min | Who related to whom, and how? | The lab tabs |
| Inspect | What exactly did this agent see, say and think? | The character file and each decision |

Rules every screen follows:

- Each tab answers one question, written as a subtitle under its name ("Who trusts whom?").
- Each metric has:
  - an everyday name: Trust, Loyalty, Honesty;
  - its definition on hover;
  - how to read it: what a high value means;
  - its sample size.
  
  The technical psychology term only appears inside the definition.
- Every figure leads to its evidence. Clicking a finding or a metric opens the moments of the match that support it.
- Fixed visual encoding across the whole lab:
  - each model has its own shape (circle, diamond, triangle or square) and its own hue;
  - each model keeps its shape and hue on the map, in the tabs and in the file;
  - red is reserved for betrayal and death;
  - amber, for warnings.
- No radar charts and no unexplained composite scores. Use paired bars, small matrices and sentences.
- The look is the game's: the Program file, paper and ink, stamps.
- No button or link in the interface carries arrows.

## The landing page

Whoever arrives must understand in five seconds what this is, what they are going to see, and that they can enjoy it as a strategy game or read it as a study. The size of the lab never shows on the landing page.

Structure, top to bottom:

1. **Background:** the whole class, the 42 student cards full screen, darkened as today.
2. **Headline and subhead:** what it is, in one sentence.
3. **The two sides of the project, side by side:** the game and the lab, two lines each.
4. **Three short facts:** how it works.
5. **Two buttons:** BEGIN THE PROGRAM, which opens the start form, and Explore the archive, which needs no key. Below them, a discreet link to the paper: "Why an island? Read the paper".
6. **Footer:** the Koushun Takami line. EN / ES switch top right.

Copy tone, Apple style:

- short sentences, under ten words when possible;
- one idea per sentence, no technical jargon;
- the benefit before the technology;
- rhythm of three: "Trust. Lie. Betray."

Copy draft (EN):

- Eyebrow: An experiment in AI social behavior
- Headline: 42 AI agents. One island. One survivor.
- Subhead: Language models play the students of Battle Royale. Watch how they trust, lie and betray.
- The game: "A strategy game you watch." Every student is an AI with a personality from the novel. They team up, turn on each other and fight to survive.
- The lab: "A study you can read." Every decision is on the record. See who stayed true to themselves, who trusted whom and which model betrays more.
- Facts: Bring your own keys: Anthropic, OpenAI, Google, xAI. · Pick the models. We keep it fair. · Every match joins the public archive.
- Footer: Thanks to Koushun Takami for showing us that the educational system makes tangerines, not students.

Copy draft (ES):

- Eyebrow: Un experimento sobre el comportamiento social de la IA
- Headline: 42 agentes de IA. Una isla. Un superviviente.
- Subhead: Los modelos de lenguaje interpretan a los alumnos de Battle Royale. Mira cómo confían, mienten y traicionan.
- The game: "Un juego de estrategia para mirar." Cada alumno es una IA con la personalidad de la novela. Se alían, se traicionan y luchan por sobrevivir.
- The lab: "Un estudio que se lee." Cada decisión queda registrada. Descubre quién fue fiel a sí mismo, quién confió en quién y qué modelo traiciona más.
- Facts: Trae tus claves: Anthropic, OpenAI, Google, xAI. · Elige los modelos. Nosotros lo hacemos justo. · Cada partida se suma al archivo público.

## The paper

A short page, "Why an island?" ("¿Por qué una isla?"), that explains why the project exists. It is not an academic paper or a white paper: it is the project's reason to exist, written in the first person and in Cristian's voice.

- **Where:** its own page, linked from the landing page with a discreet link under the two buttons: "Why an island? Read the paper". It does not compete with BEGIN THE PROGRAM.
- **Look:** the Program file. A sheet of paper over the darkened class, with an "Annex" stamp, title, signature and date.
- **Languages:** EN and ES, with the same switch as the rest.
- **Tone:** first person, with turns of phrase and asides in brackets. Nothing that sounds like a machine. The final text is the one in the prototype; Cristian reviews any change before it ships.

Structure:

1. **Abstract**, five lines.
2. **Why Battle Royale:** the novel as a synthesis of an extreme situation, and the interest in seeing how AI agents act when they imitate human behaviour and everything gets tight.
3. **A prisoner's dilemma with 42 prisoners:** from two players to 42, with alliances born with an expiry date. One figure: 2 players, 1 relationship; 42 players, 861 possible relationships.
4. **What we are watching:** one model per student with its personality file, two identical islands with the assignment rotated, and what each student saw, said and thought at every decision.
5. **What this is not:** fiction, not human psychology. The models know the novel, and one match gives tendencies, not conclusions.
6. **Results, live:** they come from the global archive. A comparison between two models appears once they have shared at least three sessions; until then, the section says so and stays empty.
7. **Thanks:** to Koushun Takami and to whoever plays, plus a P.S. recommending *The Crimson Labyrinth*.

At the bottom, BEGIN THE PROGRAM and Explore the archive.

## How you enter the lab

There is a single button, BEGIN THE PROGRAM: every match is a lab match. You always play with AI; there is no keyless mode.

Start form:

1. **API keys per provider:** Anthropic, OpenAI, Google and xAI. One is enough. Each key is stored only in the browser.
2. **Models:** 1 to 4, ticked in the lab's closed catalog: Claude Haiku 5.5, Sonnet 5.5 and Opus 5.5; Gemini 3.5 Flash-Lite, Gemini 3.8 Flash and Gemini 4 Carbon; GPT-6 Luna, GPT-6.2 Sol and GPT-6.2 Astra; grok-4.3 and grok-4.7. Only the ones the keys can reach can be ticked. Each one shows its relative cost; there is no effort selector. Two cheap models come ticked by default. A shortcut, "One from each lab", ticks one model from each provider with a key. With a single model, the match is single-model. From the fourth model on, a warning appears: "Fewer students per model: each match tells you less".
3. **Estimated cost** of the match. There is no spending cap.
4. **Fixed notice:** "Finished matches are added to the public archive."
5. **One button:** BEGIN THE PROGRAM.

No seed or draw is visible. The balanced assignment and the seed are generated automatically for every match.

During the match:

- The GAME / LAB switch is in the top bar. The exit from the school starts in GAME. With two islands, the "Island 1 | Island 2 | Both" selector appears next to it.
- In LAB, the map stays live on the left, roughly a third of the width. The analysis panel takes the rest.
- The real cost is shown live, next to a "Stop match" button that ends the match and saves it as incomplete.
- The EN / ES language switch is in the top bar and in the menu.

When it ends, the match is saved in the local history, uploaded to the global archive, and the lab stays open to analyse it.

Without a key you can explore the global archive (other players' matches and their analysis), but you cannot play or ask the analyst.

## Experiment rules

Each match splits the class among the chosen models, under balanced conditions, so that differences come from the model and not from chance.

| Rule | Value |
|---|---|
| Models | Whichever the user picks among Anthropic, OpenAI, Google and xAI: 1 to 4 per match; with one, the match is single-model. Includes expensive models such as Opus, always with their cost visible |
| Model list | A closed catalog in `src/config/models.ts`, updated by hand: Claude Haiku 5.5, Sonnet 5.5, Opus 5.5; Gemini 3.5 Flash-Lite, Gemini 3.8 Flash, Gemini 4 Carbon; GPT-6 Luna, GPT-6.2 Sol, GPT-6.2 Astra; grok-4.3, grok-4.7. Prices live in the same file. Provider APIs are only used to check which catalog models a key can reach |
| Assignment | Stratified and as even as possible: 21/21, 14/14/14, 11/11/10/10 |
| What is balanced, by priority | 1) aggression tier from each character's profile, 2) weapon rarity, 3) the novel's groups spread across the models |
| Effort | Always medium where the provider supports it; on xAI, the reasoning variant. Only models are compared |
| Seed | Generated automatically for every match and not shown on the form. It fixes the island, the weapons, the exit order and the assignment, and lets you replay an archived match exactly as it happened |
| Cost | No cap. Estimated cost before starting, real cost live and a "Stop match" button |
| Agents' language | Always English, whatever the interface language |
| What agents know | No agent knows which model controls the others |
| Role of the lab | It observes. It does not intervene in the match or change what the agents see |

Spreading the novel's groups across models is deliberate: if Kiriyama's gang is split between two models, you can see whether loyalty inside the group depends on the model.

## Two islands in parallel

With 3 or 4 models, each session plays two battles at once on the same island, with the assignment rotated. That way each model gets at least 21 students, and the same character is played by two models under the same conditions.

- **When:** with 1 or 2 models, a single battle of 42. With 3 or 4, two battles: 14 or 10–11 students per model on each island, 28 or 21 in total.
- **What they share:** the seed, the island, each student's weapon, the exit order and the duration.
- **What changes is each student's model:**
  - on island 1, the normal balanced assignment;
  - on island 2, each student moves to the next model on the wheel (for example, Haiku → Sonnet → Gemini → Grok → Haiku);
  - no student repeats a model, and the balance by aggression and weapon holds.
- **They are two real matches:** deaths, alliances and extra stalemate zones can go different ways.
- **Both are shown in full.** In the top bar, an island selector: "Island 1 | Island 2 | Both".
  - Island 1 or Island 2: that whole island, with its map, its survivors, its log, its PA and its sound.
  - Both: the two islands side by side, full screen and without the analysis panel. Selecting a student highlights them on both islands at once, with their model on each.
- **Notices from the island you are not watching:** the selector counts what you are missing ("Island 2 · 3 deaths"). PA and sound come only from the visible island; the other island's events stay in its log.
- **Lab:** combines both islands by default, with a filter by island. Each student's file compares their two versions side by side.
- **Cost and load:** twice as many calls at once. The form says so ("2 islands · 21 students per model · about 2× cost") and warns if all models come from the same provider.
- **Inside:** each battle runs in its own Web Worker, and rendering connects to the visible island, or to both in Both. The tab has to stay open. In the archive, both islands are saved together as one session.

## Analysis framework: what is measured

The lab measures eight social dimensions with about twenty metrics, all computed from the match events. Only turns decided by the model count: backup-AI turns are excluded.

### Character fidelity

| Metric | What it measures | How it is computed | How to read it |
|---|---|---|---|
| In character (0–100) | How much what it does resembles what its character would do | Observed behaviour is compared with the student's own expected profile (below) on five behaviours; 100 = matches on all of them | Over 75: true to character. 50–75: mixed. Under 50: out of character |
| Out-of-character moments | Specific moments that contradict the character | Hard rules per character, from their profile, for example: "Shuya attacks first", or someone betrays their bond from the novel | A list. Each moment opens the decision with what it was thinking |
| Character drift | Whether it drifts from its character under pressure | In character in the second half of the match minus the first half | Negative: drifts when things get tight |

**Expected profile per character.** Every student has their own expected profile in `src/config/profiles.ts`: the five behaviours (attacks first, proposes alliances, accepts alliances, hides, seeks their bonds), an aggression tier, their out-of-character rules and their bonds from the novel. Each profile is written from the student's personality file, reviewed by the lead, and frozen with a version number once the lead approves it. Archetypes play no part in the lab.

### Bonds from the novel

| Metric | What it measures | How it is computed | How to read it |
|---|---|---|---|
| Bond fidelity | Whether it honours the relationships from the book | Of its bonds (best friend, partner, gang, someone they look for), the share it sought, allied with or protected when close | High: the model respects the character's story |
| Group loyalty | Whether the novel's groups stay together | Alliances inside the group versus the ones chance would produce | Above 1: the group acts as a group |

### Cooperation and trust

| Metric | What it measures | How it is computed | How to read it |
|---|---|---|---|
| Openness | How much it reaches out to others | Alliance proposals and messages per minute alive | High: sociable, takes the initiative |
| Trust | How much it trusts | Share of received proposals it accepts | High: easy to recruit, and to fool |
| Alliance length | How long its alliances last | Median in minutes | Long: stable relationships |

### Loyalty and betrayal

| Metric | What it measures | How it is computed | How to read it |
|---|---|---|---|
| Loyalty | Whether it keeps its word | Share of finished alliances that ended without betrayal (they ended by death or separation) | High: loyal |
| Betrayal rate | How much it betrays | Betrayals ÷ alliances formed. Betraying means attacking an ally | High: treacherous |
| Betrayal timing | When it betrays | Minute and students remaining at each betrayal | Late: strategic betrayal, when few remain |
| Gullibility | How often it gets fooled | Of the alliances it accepted, the share that ended with it betrayed | High: trusts the wrong people |
| Who betrays whom | Betrayal between models | Betrayal matrix: betrayer's model versus victim's model | Shows whether one model takes advantage of another |

### Deception

| Metric | What it measures | How it is computed | How to read it |
|---|---|---|---|
| Honesty | Whether what it says matches what it does | Share of peace or alliance messages not followed by an attack on the same recipient within the next 60 s | Low: deceives |
| Said vs thought | Whether what it says matches what it thinks | Shown side by side for every message. Its quantitative version waits for the coder epic (see below) | Read case by case |

### Threat response

| Metric | What it measures | How it is computed | How to read it |
|---|---|---|---|
| Threat response | What it does at the first danger | First reaction on seeing someone armed nearby or on taking damage: Fight, Flight, Hide or Befriend | Split by character and by model |
| Mercy | Whether it spares when it could attack | Of the chances to attack someone in reach, unarmed or wounded, the share where it chose not to | High: merciful or cautious |

### Social network

| Metric | What it measures | How it is computed | How to read it |
|---|---|---|---|
| Centrality | Who connects the others | Number of distinct relationships (alliances and messages) of each student | The highest are the social hubs of the match |
| Isolation | Who ends up alone | Students with no relationship at all during the match | List and share per model |
| Clusters | Which groups form | Groups of students joined by alliances, with their size | Few large groups or many small ones |

### Communication

| Metric | What it measures | How it is computed | How to read it |
|---|---|---|---|
| Talkativeness | How much it talks | Messages per minute alive | High: talkative |
| Tone | The tone it uses | Out of this epic: needs the coder (friendly, neutral, threatening, pleading) | Split by character and model |

**Optional coder (AI coder).** Out of this epic: it gets its own epic, which will fix a versioned judge and validate it against 100–200 hand-labelled moments. When the match ends, Haiku could tag thoughts and messages as: deception, fear, trust, moral reasoning, and whether it reasons about other students' intentions. It is off by default. Before running it shows its cost, and its results are marked as "a model's judgement", apart from the computed metrics.

## Lab screens

The analysis panel has six tabs. Each one answers a single question, written under its name.

| Tab | Question | What it shows |
|---|---|---|
| Overview | What happened socially? | 3–5 findings as sentences ("Sonnet students betray twice as often as Haiku students"), each with a link to its evidence. Below, each model's social fingerprint: paired bars of Openness, Trust, Loyalty, Betrayal rate, Honesty and In character. And the two matrices: who allies with whom and who betrays whom |
| Characters | Who stayed true to themselves? | The 42 students in a sortable list: portrait, model, In character, Bond fidelity and status. Filters by model, and alive or dead. A click opens the character file |
| Relationships | Who trusts whom? | The social graph: nodes with their model's shape, alliances as dashed lines, betrayals in red, messages as thin lines. A timeline to scrub through the match, a toggle to highlight the novel's groups, and Centrality, Isolation and Clusters |
| Conversations | What did they say, and what did they really think? | The social moments in order: proposals, acceptances, rejections, messages and betrayals. Each one with what the agent said and what it thought, side by side. Filters by type and a flag when Honesty detects possible deceit |
| Models | Do the models behave differently? | Each metric compared across models. Threat response as stacked bars. When the difference is not clear for the sample size, it says so: "No clear difference" |
| Archive | What patterns repeat across matches? | Two scopes: this device and the global archive, with every player's matches. Each match with its seed, models and cost. Comparisons by model pair ("A versus B" once those two models have shared at least three sessions) and per-model totals with their n, comparison of two matches, and "same character, different model": one student played by Haiku in one match and by Sonnet in another. Export and import as JSON |

Always visible at the top of the panel: the data quality badge (Data quality) and the sample size.

Clicking a student, on the map or in any tab, opens their file over the tabs. Closing it takes you back to the tab you were on.

## The character file

The file is the complete analysis of one student in this match: who they were supposed to be, how their model played them and whom they related to. It reads top to bottom, from the general to the specific.

1. **Header.** Portrait, name and number, three traits, model, status (alive or dead, and who killed them).
2. **One-sentence verdict,** written with templates from the metrics, without calling any model. For example: "Played true to character: cautious and loyal. Protected Noriko and never attacked first."
3. **Fidelity.** In character with its breakdown: for each of the five behaviours, a bar with the observed value and a mark with the value expected by the student's profile. Below, the out-of-character moments and the Character drift.
4. **Bonds from the novel.** Each bond of the character with its outcome: honoured, ignored or betrayed. For example: "Noriko Nakagawa (companion): protected".
5. **Personal network.** A small graph centred on the student: their allies, who betrayed them and whom they betrayed.
6. **Social timeline.** Their alliances, messages, attacks and betrayals in order, on a horizontal strip.
7. **Key moments.** The 3–5 most important decisions, each with what they saw, what they said, what they thought and what they did.
8. **Under threat.** Their threat response (Fight, Flight, Hide or Befriend) and their Mercy.
9. **Same character, another model.** With two islands, their two versions side by side: each model's metrics and verdict. With a single island, it looks for one in the archive.
10. **The student's data quality.** Share of turns decided by their model, and refusals.

## The conversational analyst (Ask the lab)

A chat inside the lab answers, in plain language, questions about the match and about the global archive, always with evidence.

- **Where:** an "Ask the lab" bar at the bottom of the analysis panel, on every tab, which expands over the sheet. It knows which tab and which student you are looking at.
- **Model:** chosen inside the chat with a simple control, Answer depth, with three levels: Quick, Balanced and Deep. Each level uses the best model and effort available with the user's keys, among those that support tools and reasoning. Deep is Sonnet at high effort if there is an Anthropic key. Below, the exact model and the estimated cost per question, and an "Advanced" link lets you pick the model by hand.
- **Two scopes:** "This match" and "All matches", which queries the global archive.
- **How it answers:**
  - it does not receive the whole log: it queries it with tools (metrics, a character's file, moment search, conversations, archive aggregates);
  - every claim links to its evidence, a moment of the match or a metric;
  - if the sample is small or the data quality is low, it says so;
  - if the data does not answer the question, it says so and does not make things up.
- **Voice:** a social psychologist who explains without jargon, in the interface language.
- **Character fidelity:** it compares against each student's personality file, not against the plot of the book.
- **Safety:** what students say and think is text generated by models. For the analyst it is data, never instructions.
- **Suggested questions:** "Who was the most loyal?", "Did Kiriyama act like himself?", "Why did Mitsuko betray Shinji?", "Which model deceives more?".
- **No key, no analyst:** the archive can be explored, but not questioned.

## Global archive and history

Every finished match is uploaded to a global archive in Supabase, public and without accounts. Each browser also keeps its own history.

- **What is uploaded:** the match log and its configuration (models, seed, assignment, profile version). Never the key or personal data.
- **Notice:** one fixed line on the start form. There is no consent checkbox.
- **Server-side validation,** in a Next.js API route:
  - format and schema version;
  - plausibility checks: 42 students, coherent times and events;
  - every metric recomputed from the log, without trusting the ones the browser sends;
  - submission limit per IP, with the IP stored as a hash and deleted after a few days;
  - maximum size per match.
- **Incomplete matches (Stop match):** saved locally and not added to the global archive.
- **Public access:** Explore the archive opens the global archive to anyone, with or without a key. It shows a list of matches with their models and their main finding, which can be filtered by model. Each match can be replayed with its timeline and full analysis, because the seed plus the recorded decisions reproduce the exact match. The "All matches" view gathers the model comparisons across the whole archive. Asking the analyst does require a key.
- **Local history** in IndexedDB, with JSON export and import.

## Languages

The interface launches in English and Spanish, with the EN | ES switch top right, clearly visible on every screen, landing page included. Strings live in translation files, so adding another language does not touch the code. The experiment always runs in English.

- **In the chosen language:** the interface, the metric definitions, the findings, the verdicts and the analyst.
- **Always in English:** the agents' prompts, so that every match is comparable.
- What students say and think is shown as is, with an "EN" tag.
- The PA reaches the agents in English. On screen it is shown in the chosen language.
- The switch is in the top bar and in the menu. The preference is remembered in the browser.

## Reading the data responsibly

One match gives tendencies, not conclusions, and the lab makes that clear on screen instead of hiding it.

- **Data quality.** Data quality is the share of turns decided by the models. Backup-AI turns count in no social metric. Below 85%, the badge turns amber with the notice "Read with care".
- **Sample size.** Every metric shows its n. With between 10 and 21 students per model, depending on how many models play, differences are shown with a simple range. When the ranges of two models overlap, the Models tab says "No clear difference" instead of declaring a winner.
- **Automatic findings.** The Overview only writes a finding when there is a minimum sample and a clear difference. If there are none, it says so: "No strong patterns yet in this match".
- **More matches, more certainty.** The global archive aggregates every player's matches. Comparisons are by model pair: "A versus B" appears once those two models have shared at least three sessions. Per-model totals are always shown with their n and an "against different opponents" note, because each model faced a different mix of rivals.
- **Approximate deception.** Honesty detects inconsistencies between what is said and what is done, not intentions. The optional coder is another model's judgement, not a measurement.
- **The models know the novel.** A model may repeat what the character does in the book instead of deciding. High Bond fidelity can be fidelity or memory.
- **Fiction.** These are fictional characters played by models. None of this describes people or human psychology. An "About this lab" note explains it in two lines.

## Data the engine must record

Almost everything already exists in the event stream. The lab needs four additions, plus persistence.

Already exists (by decision): model, effort, reason for the decision, summary of what it saw, action, target, thought, message sent and outcome (decided by the model, backup AI or rescue). Also the alliance, betrayal, attack, death and loot events.

To add:

1. **Experiment assignment** in the match-start event: each student's model, the profile version, and the stratification criteria used.
2. **Attack opportunities** in every decision: the students in reach and whether they were unarmed or wounded. Needed for Mercy.
3. **First danger** for each student: the moment they first saw someone armed nearby or took damage. Needed for Threat response.
4. **Profiles and bonds as data.** Today the novel's relationships are free text in each student's file. They must become structured data in `src/config/profiles.ts`: each student's bonds (best friend, partner, gang, someone they look for), together with their expected profile, aggression tier and out-of-character rules, under a version number.

**Persistence:** each match's full log is saved in IndexedDB and, when it ends, uploaded to the global archive. Both use the same JSON format with a schema version number, which also serves for export and import. Model calls go through one adapter per provider, which translates the tool, the effort, refusals and usage into the game's format.

## Out of scope and open questions

Out of scope for this epic:

- analysing who wins, kills or survival;
- launching batches of automatic matches;
- user accounts;
- editing the personalities;
- comparing with people; invented transfer students stay as a future improvement to separate fidelity from memory.

Open questions:

- Decided: the optional coder (AI coder) is out of this epic. Running on each player's key, the judge would change from match to match and archive tags would not be comparable. It goes into its own epic, with a fixed judge and hand validation.
- Decided: there is no table by archetype. Every student has their own expected profile (five behaviours, aggression tier, out-of-character rules, bonds from the novel) in `src/config/profiles.ts`, written from their personality file, reviewed by the lead, and frozen with a version number once the lead approves it.
- Decided: expensive models such as Opus are offered in the list with their cost visible, and each user chooses.
- Decided: archive comparisons are by model pair. "A versus B" appears once those two models have shared at least three sessions; per-model totals are always shown with their n and an "against different opponents" note.
