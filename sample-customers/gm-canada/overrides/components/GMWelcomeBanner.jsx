import React from 'react';

export default function GMWelcomeBanner({ name }) {
  return (
    <section className="gm-welcome-banner">
      <h2>Welcome{name ? `, ${name}` : ''} to GM Canada Rewards</h2>
      <p>Earn points on every service visit and accessory purchase.</p>
    </section>
  );
}
