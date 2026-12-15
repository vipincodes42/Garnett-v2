// @flow

import './DuesApp.css';
import 'containers/PledgeApp/PledgeApp.css';
import { errorMessage } from 'helpers/auth';
import { getTabStyle } from 'helpers/functions';
import { MyDues } from './components/MyDues';
import { ManageDues } from './components/ManageDues';
import { ReviewPayments } from './components/ReviewPayments';
import type { User } from 'api/models';

import React, { PureComponent, type Node } from 'react';
import { BottomNavigation, BottomNavigationItem } from 'material-ui/BottomNavigation';
import FontIcon from 'material-ui/FontIcon';
import Snackbar from 'material-ui/Snackbar';

type Props = {
  history: RouterHistory,
  state: User
};

type State = {
  index: number,
  isTreasurer: boolean,
  open: boolean,
  message: string
};

export class DuesApp extends PureComponent<Props, State> {
  state = {
    index: 0,
    isTreasurer: false,
    open: false,
    message: ''
  };

  componentDidMount() {
    localStorage.setItem('route', 'dues-app');
  }

  // MyDues loads first and tells us whether to show the treasurer tabs
  setTreasurer = (isTreasurer: boolean) => this.setState({ isTreasurer });

  notify = (messageOrError: string | Error) => {
    const message = typeof messageOrError === 'string'
      ? messageOrError
      : errorMessage(messageOrError);
    this.setState({ message, open: true });
  }

  handleRequestClose = () => this.setState({ open: false });

  select = (index: number) => this.setState({ index });

  goHome = () => {
    const { history } = this.props;
    const prevPath = history.location.state || 'home';
    history.push(prevPath);
  }

  get header(): string {
    return ['My Dues', 'Manage Dues', 'Review Payments'][this.state.index];
  }

  get body(): ?Node {
    switch (this.state.index) {
      case 1:
        return <ManageDues notify={this.notify} />;
      case 2:
        return <ReviewPayments notify={this.notify} />;
      default:
        return (
          <MyDues
            notify={this.notify}
            setTreasurer={this.setTreasurer}
          />
        );
    }
  }

  tab(index: number, label: string, icon: string) {
    const active = this.state.index === index;
    return (
      <BottomNavigationItem
        label={<span style={getTabStyle(active)}>{label}</span>}
        icon={<FontIcon style={getTabStyle(active)} className={icon} />}
        onClick={() => this.select(index)}
      />
    );
  }

  render() {
    const { index, isTreasurer, open, message } = this.state;

    return (
      <div>
        <div id="dues-container" className={isTreasurer ? 'with-tabs' : ''}>
          <span id="back-button" onClick={this.goHome}>←</span>
          <h1 className="dues-app-header">{this.header}</h1>
          {this.body}
        </div>

        {isTreasurer && (
          <BottomNavigation className="bottom-tabs" selectedIndex={index}>
            {this.tab(0, 'My Dues', 'icon-user')}
            {this.tab(1, 'Manage', 'icon-list-alt')}
            {this.tab(2, 'Review', 'icon-bell-alt')}
          </BottomNavigation>
        )}

        <Snackbar
          open={open}
          message={message}
          action="Close"
          autoHideDuration={4000}
          onActionClick={this.handleRequestClose}
          onRequestClose={this.handleRequestClose}
        />
      </div>
    );
  }
}
