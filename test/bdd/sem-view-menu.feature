Feature: sem-view-menu — the floating view controls menu
  A small header control opens a menu of view actions (full width,
  print view) on hover, focus or tap. Closed, only the trigger is
  visible and nothing covers the page; the page reads identically
  without JavaScript.

  Scenario: Reader opens the menu
    Given a document with the SemText bundle and a view menu in its header
    When the reader hovers, focuses or taps the trigger
    Then the menu shows the full-width and print-view actions
    And the trigger reports aria-expanded="true"

  Scenario: Reader dismisses the menu
    Given the menu is open
    When the reader presses Escape, moves focus away, or clicks outside
    Then the menu closes and reports aria-expanded="false"
    And focus returns to the trigger when the open was keyboard-driven

  Scenario: Menu actions act on the view
    Given the menu is open
    When the reader activates the print action
    Then the document print flow runs
    And the menu closes

  Scenario: The page reads without JavaScript
    Given the SemText bundle never loads
    Then the element renders nothing that covers or obscures page content
