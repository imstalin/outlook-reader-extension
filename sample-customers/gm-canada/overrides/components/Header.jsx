import React from 'react';

export default function Header({ title = 'GM Canada Rewards' }) {
  return (
    <header className="gm-header" data-customer="gm-canada">
      <img src="/gm-logo.svg" alt="GM Canada" className="gm-header__logo" />
      <div className="gm-header__brand">{title}</div>
      <nav className="gm-header__nav">
        <a href="/">Home</a>
        <a href="/rewards">My Rewards</a>
        <a href="/dealers">Find Dealer</a>
        <a href="/account">My Account</a>
      </nav>
    </header>
  );
}
