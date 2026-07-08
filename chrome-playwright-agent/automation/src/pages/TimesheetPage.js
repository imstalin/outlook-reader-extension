/**
 * Timesheet Page Object — fills daily work entry.
 *
 * Replace the locator strings below with your actual portal selectors. They
 * are written so that swapping the CSS / role queries is the only change you
 * should need.
 */

class TimesheetPage {
  constructor(page, logger) {
    this.page = page;
    this.log = logger;

    this.addEntryButton = page.getByRole("button", { name: /add.*entry/i });
    this.dateInput = page.locator('input[name="date"], input[type="date"]');
    this.projectField = page.locator(
      '[name="project"], [data-test="project-select"]'
    );
    this.taskField = page.locator(
      '[name="task"], [data-test="task-select"]'
    );
    this.hoursInput = page.locator(
      'input[name="hours"], input[data-test="hours"]'
    );
    this.notesInput = page.locator(
      'textarea[name="notes"], textarea[data-test="notes"]'
    );
    this.submitButton = page.getByRole("button", {
      name: /submit|save|finalize/i,
    });
  }

  async openEntryForm() {
    this.log.info("Opening new timesheet entry");
    if (await this.addEntryButton.first().isVisible().catch(() => false)) {
      await this.addEntryButton.first().click();
    }
  }

  async fill({ date, project, task, hours, notes }) {
    this.log.info("Filling timesheet fields", { date, project, task, hours });

    if (date) {
      await this.dateInput.first().fill(date).catch(async () => {
        await this.dateInput.first().click();
        await this.page.keyboard.type(date);
      });
    }

    if (project) await this.fillCombobox(this.projectField, project);
    if (task) await this.fillCombobox(this.taskField, task);

    if (hours != null) {
      await this.hoursInput.first().fill(String(hours));
    }
    if (notes) {
      await this.notesInput.first().fill(notes);
    }
  }

  async fillCombobox(locator, value) {
    const el = locator.first();
    try {
      await el.fill(value);
      await this.page.keyboard.press("Enter");
    } catch (_) {
      await el.click();
      await this.page.keyboard.type(value);
      await this.page.keyboard.press("Enter");
    }
  }

  /**
   * Performs the final submit. Caller is expected to have already prompted the
   * user for approval before invoking this.
   */
  async submit() {
    this.log.info("Clicking final submit");
    await this.submitButton.first().click();
    await this.page
      .waitForLoadState("networkidle", { timeout: 30000 })
      .catch(() => {});
  }
}

module.exports = { TimesheetPage };
