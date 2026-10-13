# x-sem — Terms of Use (DRAFT)

> **DRAFT — REQUIRES LEGAL REVIEW BEFORE PUBLICATION.**
> This is a working draft for the x-sem feature (design doc:
> `spec/x-sem.md`, §5). It has not been reviewed by a lawyer. No
> licence, operator identity, or legal status stated in it has been
> decided; items marked **[TO CONFIRM]** are open decisions the
> reviewed version must settle. Until that review is done this text
> must not be shown to users or treated as binding (Q4).

These terms govern use of the x-sem tool: describing and generating
an element, revising it in the playground, downloading it, and
submitting it for review. "We" means the team operating the SemText
site **[TO CONFIRM: operating legal entity]**. "You" means anyone who
uses x-sem. An "element" means a generated `x-sem-*` web component
and the files produced from it.

## 1. What happens when you use x-sem

- You describe an element in plain language; the tool asks follow-up
  questions and generates a browser component. You can revise it in
  the playground, and every revision is generated and checked the
  same way as the first version.
- **Every element you generate is logged, whether or not you submit
  it.** Downloading an element ("use it now") without submitting
  still leaves a record. We say this here so it is not a surprise:
  the log exists so elements can be reviewed, so useful ones can be
  offered to other users, and to improve the generator.
- Descriptions pass an automated profanity filter and automated
  checks before generation. Input or output that fails the checks is
  rejected and never rendered.

## 2. Submitting an element

- Submitting is voluntary. A submission is the element, your notes
  about what it is for, and an email address.
- Your email is used only to tell you when the element has been
  reviewed and whether it was accepted. It is stored with the
  submission and is **never published**.
- Review is done by people. An element can be accepted, rejected, or
  left pending; we do not guarantee any particular outcome or
  timescale.

## 3. Accepted elements and the public vocabulary

- If your submitted element is accepted, it may be incorporated into
  the public SemText vocabulary: listed publicly, suggested to other
  users, and — later, by a rename — adopted as a core `sem-*`
  element.
- Accepted submissions are credited to the submitter. Credit never
  includes your email address; we will contact you at the address you
  gave to agree what name or handle the credit uses **[TO CONFIRM:
  credit mechanics]**.
- By submitting, you confirm the element is yours to share and agree
  that it may be published and credited as described here **[TO
  CONFIRM: the exact rights grant this implies — see §7]**.

## 4. The generated code is provided as-is

- Generated code is produced automatically by an AI system. It is
  **provided as-is, with no warranty of any kind**: no promise that
  it works for your purpose, is fit for a particular use, is secure,
  or is free of defects. The automated checks we run (one component,
  no network calls, a restricted import allowlist) reduce obvious
  risks; they are not a security audit and not a guarantee.
- You choose whether and where to run generated code. Read it before
  you rely on it. To the maximum extent permitted by law, we are not
  liable for loss or damage caused by generated code or your use of
  it **[TO CONFIRM: liability cap and governing law]**.

## 5. What you must not submit or generate

Do not use x-sem to create or submit content that:

- is unlawful, or infringes anyone's rights (including copyright,
  trade mark, privacy, or publicity rights);
- is abusive, harassing, hateful, defamatory, or sexually explicit;
- contains malware, or tries to get around the automated checks;
- impersonates another person, or contains personal data about
  someone who has not agreed to it.

The same rules apply to public comments and votes on the browse page.

We may reject, remove, or refuse to publish any element, description,
comment, or vote at any time and for any reason, including a breach
of these terms. There is no guaranteed appeal, though we aim to be
reasonable.

## 6. What we keep, for how long, and how to get it removed

- For every element we keep: your description and dialogue answers,
  the generated code, the submitter identity (your email if you
  submitted, `anonymous` otherwise), a timestamp, the review decision
  with reviewer notes, and a quality grade. Public pages show the
  element, its description, votes, and comments — never your email.
- We keep records for as long as they are useful for review, for
  building the public vocabulary, and for improving the generator. A
  concrete retention period has not been fixed yet and will be stated
  here before public launch **[TO CONFIRM: retention period]**.
- To ask for deletion of your submission or your records, reply to
  any review notification or write to the contact address published
  on the x-sem page **[TO CONFIRM: contact address]**. We will remove
  your data from the review store and public listings. Copies already
  incorporated into the public vocabulary, already downloaded by
  others, or already in backups may persist; for a public element we
  can promise removal of your credit and personal data, not erasure
  of every copy.

## 7. Licensing of downloads

- **No download licence has been decided yet.** When these terms are
  finalised, this section will state which licence the two download
  files (`x-sem-<name>.js` and `x-sem-<name>.css`) carry and what you
  may do with them.
- Until then the x-sem feature runs in a private/beta posture. No
  licence beyond permission to try the downloaded files in your own
  projects is granted or implied, and nothing here transfers
  ownership of anything to you or to us.
- What you may do with downloads and what rights you grant by
  submitting are separate questions; the reviewed terms must settle
  both together **[TO CONFIRM]**.

## 8. Changes to these terms

These terms will change as x-sem moves from beta to public launch.
Material changes will be announced on the x-sem page before they take
effect **[TO CONFIRM: notice mechanism]**. Using x-sem after a change
takes effect means you accept the changed terms.

## 9. Before this draft can be published

Legal review must settle at minimum: the operating entity and
governing law (preamble, §4), the rights grant for submitted elements
together with the download licence (§3, §7), the retention period and
contact address (§6), and the change-notice mechanism (§8). Until
then this document is an internal draft only.
