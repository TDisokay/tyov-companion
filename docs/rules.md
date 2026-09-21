# Rulebook mapping and interpretation decisions

Source: supplied *Thousand Year Old Vampire*, Tim Hutchings, version 1.04, 94 PDF pages. References below use **printed page labels**, not PDF viewer indices. The main rules, relevant base/alternate prompt exceptions, and Appendix Five informed the model. This is a mechanics specification, not a substitute for the prompt book.

| Rule | Source | Model / enforcement |
|---|---|---|
| Five trait categories: Memories, Skills, Resources, Characters, Marks | iii | Experiences are children of Memories, not a sixth independent trait pool. |
| Start with five Memory slots; each normally holds up to three Experiences | iv–vii | `memory_slots`, `memories`, `experiences`; deferred capacity and nonempty checks. Five is not a permanent global cap. |
| Every new Experience immediately belongs to a Memory | vi–vii | Non-null composite foreign key; an uncommitted UI draft is not an Experience record. |
| A Memory groups related events; Experiences are concise first-person sentences | iv–vii | Text fields plus guidance, not an unreliable sentence-count regex. Thematic fit requires a player decision. |
| Forget a chosen Memory to make space; preserve readable lost records | iii, vii | `location='forgotten'`; retain Experiences and historical exports. No FIFO eviction. |
| One Diary at a time, containing 1–4 Memories; it is a Resource | x | Unique active Diary per holder; deferred minimum/maximum check; creates and first deposits are atomic. |
| Diary Memories leave the mind; no further Experiences can be added | x | Separate location and persistent `ever_diary` flag; append protection even after restoration. |
| Losing a Diary loses all Memories it contains | x | Resolution command must mark contents forgotten and lose Resource atomically; SQL refuses a retained Memory in a lost Diary. |
| Skills are checked once, separately from being lost | xi | `checked` and `state` are independent. Engine rejects checking an already checked Skill; prompt-authorized unchecking is possible. |
| Stationary Resources cannot travel with the vampire | xii | `stationary`; engine applies loss only when the relevant prompt instructs it. |
| Characters may be mortal or immortal; old age is narrative, not a fixed turn timer | xiii | Room-level Character identity with per-vampire relationships; no automatic death every N turns. |
| Marks describe visible abnormality and concealment | xiv | Separate `marks` table; ordinary editing cannot silently remove one. |
| Creation: 3 Skills, 3 Resources, at least 3 mortals, an immortal, a Mark, 5 Memories each with one Experience | xv–xvi | Deferred activation validator plus later creation wizard. Three middle Experiences combine pairs of traits; the final one explains the transformation. |
| Navigation is d10 minus d6; zero revisits; exhausted entries advance to the next prompt | xvii | Signed result, per-prompt claimed tiers; Phase 2 engine, not `abs()` or reroll-on-zero. |
| Failed Skill check may cost a Resource; unavailable Resource loss may require a Skill check; inability to pay ends play | xviii | Typed costs and substitutions in Phase 2. Never substitute Memories, Characters or Marks. Explicit `lose Skill` differs from `check Skill`; ambiguous substitutions must be documented in that phase. |
| Journal prose does not override Memories; Memories only change when a prompt permits it | xx | Separate journals and Experiences; no arbitrary editable snapshot endpoint. |
| Slots can be lost | base prompts 22.3, 41.1 | Retire a slot, forget its Memory if occupied; preserve both records with source reference. |
| A Memory can become permanent and no longer occupy a slot | base 33.2 | `location='permanent'`, no slot/container; immutability guards. Rewrite before promotion in the same transaction. |
| Additional thematic slot | base 52.1 | Add slot with a restriction and rule reference. |
| Nonstandard memory storage and capacity | Appendix I, e.g. alternate 46, 51 | Resource memory containers and explicit slot/Memory capacity with source references. Alternate entries must be curated; arbitrary prompt prose is not machine-executable. |
| Epistolary play is simultaneous, with letters and coordinated fictional timelines | 142 | Independent pending resolutions, letters shared to room, chronology notes; no global turn wait in async mode. |
| Quick group play is turn-based; optional 2d10 minus d6 | 142 | Live cursor; room-level opt-in dice setting. Default remains d10 minus d6. |
| Another player's previously encountered prompt advances to its first unused entry | 143 | Room-wide prompt claims by default; reserve atomically before writing to prevent collisions. |
| Shared NPCs and per-vampire relationships | 143 | A Character has no owning player. Its creator is provenance only. |
| Resources can be taken/transferred between vampires | 143 | One current holder per Resource. Shared visibility does not duplicate ownership. |
| Optional theft when told to lose a Resource: d6 1–3 transfers it; 4–6 loses it to both, satisfying the loss | 143 | Opt-in `allow_theft`, separate d6 event, atomic ownership/loss command in Phase 2/4. |

## Explicit decisions where the source needs interpretation

1. **Diary discrepancy:** the normative main rule on x says four. The later play example (145) and record sheet (148) describe three. This implementation follows page x: four. The PDF's printed page x was also visually inspected.
2. **Prompt sharing in epistolary mode:** the shared-entry paragraph follows the Quick Game section. Apply it to both online modes by default to meet the shared multiplayer experience requested. `prompt_scope='vampire'` is an optional house rule for independent epistolary progression, chosen before play and then fixed.
3. **Start and boundaries:** the extracted main play instructions do not explicitly specify a complete boundary algorithm. Start the navigation cursor at position 1 and roll before the first encounter, as well as every subsequent encounter (a +3 result selects prompt 4); clamp below 1 to 1; beyond the last available entry return `require-ending` for an explicit ending decision. Do not silently wrap around or manufacture prompt text. Label these app conventions in settings/help.
4. **Entry counts are data:** not all entries have three tiers. End prompts and Appendix I variants may have fewer or more. Do not globally hardcode `tier: 1 | 2 | 3`.
5. **Diary transfers:** Memories keep their original vampire attribution, but their holder sees them through the transferred Resource. The original vampire does not regain mind access. The book does not fully specify Diary theft between player vampires; this is the app's physical-object interpretation. A recipient with an active Diary must resolve the one-Diary conflict atomically.
6. **Privacy:** character sheets and shared pools are room-visible. Personal journal prose defaults to owner-only; letters default to room-visible in the UI. Forgotten text remains available in the player's archive but is excluded from the vampire's current knowledge view.
7. **Rule exceptions:** capacity changes need a named prompt reference. This records evidence; it does not prove the effect is legal. The server must validate the chosen effect against the currently reserved prompt. No client-controlled “ignore rules” toggle.
8. **Narrative judgments:** whether a sentence is evocative, an NPC has aged, a restriction fits, or a Memory is thematically related remains a player decision. Automated constraints cover bookkeeping, not interpretation of the fiction.
