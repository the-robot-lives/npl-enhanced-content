Feature: sem-open-questions — the open-question answer form
  An author lists open questions as child sem-open-question entries.
  The reader answers each question in place, the answers survive a
  reload, and a copy affordance emits Question/Answer pairs that can
  be pasted into a chat. The page reads identically without JavaScript.

  Scenario: Reader answers each open question
    Given a document with three authored open questions
    When the page loads with the SemText bundle
    Then each question shows one answer input labelled from its question text
    And typing into an input records that answer without leaving the page

  Scenario: Answers survive a reload
    Given the reader has typed answers into two of the questions
    When the document is reloaded
    Then each typed answer reappears in its own input
    And unanswered questions stay empty

  Scenario: An entry with options offers a multiple-choice form
    Given an entry carrying sem-option children, one marked recommended
    When the page loads with the SemText bundle
    Then each option is a single-select button, the recommended one first and marked
    And the entry's textarea is that choice's notes field
    And the chosen option and its notes survive a reload
    And the copy output carries "Chosen:" and "Notes:" lines for that entry

  Scenario: Copy produces Question/Answer pairs
    Given the reader has answered at least one question
    When the copy control is used
    Then the clipboard receives plain text with a "Question:" line and an "Answer:" line per question
    And a live region confirms the copy for assistive technology

  Scenario: The page reads without JavaScript
    Given the SemText bundle never loads
    Then every question is visible as ordinary text
    And no question text is hidden or duplicated

  Scenario: An entry without a <question> child still renders its question
    Given an entry carries its question as the entry's own text and no <question> child
    When the page loads with the SemText bundle
    Then the entry's own text labels the answer input
    And the typed answer never leaks into the rendered question text

  Scenario: Authoring without a <question> child is flagged
    Given semtext-validate reads a document with a sem-open-question entry lacking a <question> child
    Then the validator reports an error naming the <question> child requirement
    And an empty <question> child is reported the same way
