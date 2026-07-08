/**
 * PeopleSoft Page Object — fills a weekly elapsed-time row.
 *
 * PeopleSoft markup uses generated IDs (e.g. TIME_RPTG_RPT_DUR$0). The
 * locators below use partial id matching so they survive minor renames; tune
 * them to your tenant.
 */

class PeopleSoftPage {
  constructor(page, logger) {
    this.page = page;
    this.log = logger;

    this.contentFrame = page.frameLocator(
      'iframe[name="TargetContent"], iframe[id*="ptifrmtgtframe"]'
    );

    this.dateCell = this.contentFrame.locator(
      'input[id*="PUNCH_DTTM"], input[id*="DUR_DT"]'
    );
    this.hoursCell = this.contentFrame.locator(
      'input[id*="TIME_RPTG_RPT_DUR"], input[id*="TL_QUANTITY"]'
    );
    this.timeReportingCode = this.contentFrame.locator(
      'input[id*="TIME_RPTG_CD"]'
    );
    this.projectField = this.contentFrame.locator(
      'input[id*="PROJECT_ID"]'
    );
    this.taskField = this.contentFrame.locator('input[id*="ACTIVITY_ID"]');
    this.notesField = this.contentFrame.locator('textarea[id*="COMMENT"]');
    this.submitButton = this.contentFrame.locator(
      'a[id*="TL_LINK_WRK_TL_SUBMIT_PB"], input[id*="#ICSave"]'
    );
  }

  async fillRow({ date, project, task, hours, notes }) {
    this.log.info("Filling PeopleSoft row", { date, project, task, hours });

    if (date) {
      await this.dateCell.first().fill(date).catch(() => {});
    }
    if (project) {
      await this.projectField.first().fill(project).catch(() => {});
    }
    if (task) {
      await this.taskField.first().fill(task).catch(() => {});
    }
    if (hours != null) {
      await this.hoursCell.first().fill(String(hours));
    }
    if (notes) {
      await this.notesField.first().fill(notes).catch(() => {});
    }
    // Trigger PeopleSoft's blur-driven recalc.
    await this.page.keyboard.press("Tab").catch(() => {});
  }

  async submit() {
    this.log.info("Submitting PeopleSoft entry");
    await this.submitButton.first().click();
    await this.page
      .waitForLoadState("networkidle", { timeout: 30000 })
      .catch(() => {});
  }
}

module.exports = { PeopleSoftPage };
