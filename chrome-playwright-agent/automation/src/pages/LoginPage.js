/**
 * Generic login Page Object.
 *
 * Selectors are intentionally generic — adjust the locator strings to match
 * your real portal markup. This object never auto-submits MFA / CAPTCHA;
 * if either is detected it pauses and lets the human finish login manually.
 */

class LoginPage {
  constructor(page, logger) {
    this.page = page;
    this.log = logger;
    this.usernameInput = page.locator(
      'input[name="username"], input[type="email"], input[name="email"]'
    );
    this.passwordInput = page.locator(
      'input[name="password"], input[type="password"]'
    );
    this.submitButton = page.locator(
      'button[type="submit"], input[type="submit"]'
    );

    this.mfaIndicators = page.locator(
      'text=/verification|mfa|two[- ]?factor|authenticator|otp/i'
    );
    this.captchaFrame = page.frameLocator(
      'iframe[src*="recaptcha"], iframe[src*="captcha"]'
    );
  }

  async goto(url) {
    this.log.info("Navigating to login", { url });
    await this.page.goto(url, { waitUntil: "domcontentloaded" });
  }

  async login(username, password) {
    if (!username || !password) {
      throw new Error("Missing credentials in .env");
    }
    this.log.info("Filling credentials");
    await this.usernameInput.first().fill(username);
    await this.passwordInput.first().fill(password);

    this.log.info("Submitting login");
    await Promise.all([
      this.page.waitForLoadState("domcontentloaded").catch(() => {}),
      this.submitButton.first().click(),
    ]);

    await this.handleMfaIfPresent();
  }

  async handleMfaIfPresent() {
    const mfaVisible = await this.mfaIndicators
      .first()
      .isVisible()
      .catch(() => false);
    const captchaVisible = await this.captchaFrame
      .locator("body")
      .first()
      .isVisible()
      .catch(() => false);

    if (mfaVisible || captchaVisible) {
      this.log.warn(
        "MFA or CAPTCHA detected — pausing for manual completion. Resume from the browser when done."
      );
      // Wait for portal home-style markers that indicate the user finished login.
      await this.page
        .waitForURL((url) => !/login|signin|sso|auth/i.test(url.toString()), {
          timeout: 5 * 60 * 1000,
        })
        .catch(() => {
          this.log.warn(
            "Timed out waiting for MFA completion (5 min). Continuing anyway."
          );
        });
    }
  }
}

module.exports = { LoginPage };
