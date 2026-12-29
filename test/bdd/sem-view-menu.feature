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

  Scenario: Full width widens the reading surface and is remembered
    Given the menu is open
    When the reader activates the full-width action
    Then the reading area of the page widens and tables and code blocks may use the extra width
    And the choice is stored under the semtext.view.full-width key
    When the reader reloads the page
    Then the page comes back widened and the full-width item reports aria-checked="true"

  Scenario: Full width never changes print output
    Given the full-width choice is on
    When the reader prints or previews the document
    Then the printed document keeps the normal reading width

  Scenario: Toggling full width off returns to the normal width
    Given the full-width choice is on
    When the reader activates the full-width action again
    Then the reading area returns to its normal width
    And the stored choice is cleared

  Scenario: The keyboard reopens the menu after Escape
    Given the menu was opened and closed again by the keyboard
    When the reader presses Enter or Space on the focused trigger
    Then the menu reopens with focus on the first action
    And no view action runs and no preference changes

  Scenario: Arrow keys move focus between the menu actions
    Given the menu is open with focus on one of its actions
    When the reader presses ArrowDown or ArrowUp
    Then focus moves to the neighbouring action, wrapping around at both ends
    And no action runs until the reader activates it

  Scenario: The page reads without JavaScript
    Given the SemText bundle never loads
    Then the element renders nothing that covers or obscures page content
