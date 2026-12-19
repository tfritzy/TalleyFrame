# Rules for anyone working on Tallyframe

## Product copy
- Never put the prompt, plan wording, notes or explanations of how something works into the UI. "Add a rule to not put the gosh darn prompt in the UI. You're building a product!" (Tyler)
- Copy is for customers: short labels, numbers and actions. No sentences that narrate what the app does behind the scenes ("your device makes it smaller first", "we look at every frame", "this frame shows what we found").
- Prefer a label and a value ("About 424 MB", "First hour each month: Free") over a sentence.
- Before shipping UI text, read every string you added and cut anything a customer wouldn't need to act.

## Code
- No `export default` in TypeScript except where Next.js requires it; use `export const`.
- No explanatory comments.
- Never cast to `any`.

## Working with Tyler
- When asking Tyler to run something (a workflow, a page, a setting), always include the direct link to it.
