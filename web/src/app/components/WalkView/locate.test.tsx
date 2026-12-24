// @vitest-environment jsdom
import { fireEvent } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { mapStub } from '../Map/mapStub.test-support';
import {
  button,
  CACHES,
  FAR,
  located,
  NEAR,
  renderWalk,
} from './walkView.test-support';

vi.mock('../Map', () => import('../Map/mapStub.test-support'));

const locate = () => button('Show and follow my position');
const followed = () => mapStub.props?.follow;
const press = (name: string) => fireEvent.click(button(name));

beforeEach(() => {
  localStorage.setItem('lang', 'en');
});

it('shows the whole walk at its end, and follows the walker from there once asked to', () => {
  const { rerenderWith } = renderWalk({ location: FAR });
  expect(locate()).toHaveAttribute('aria-pressed', 'true');
  press('Finish');
  expect(mapStub.props?.frame?.points).toEqual(CACHES);
  expect(followed()).toEqual([]);
  expect(locate()).toHaveAttribute('aria-pressed', 'false');

  fireEvent.click(locate());
  expect(locate()).toHaveAttribute('aria-pressed', 'true');
  expect(followed()).toEqual([{ latitude: 47.5, longitude: 9.4987 }]);
  rerenderWith({ location: NEAR });
  expect(followed()).toEqual([{ latitude: 47.5, longitude: 9.4998 }]);

  press('map pan');
  expect(followed()).toEqual([]);
  expect(locate()).toHaveAttribute('aria-pressed', 'false');
});

it('follows the walker to the next cache again once resumed, and shows the whole walk at the next end', () => {
  renderWalk({ location: FAR });
  press('Finish');
  fireEvent.click(locate());
  press('Resume walk');
  expect(followed()).toHaveLength(2);
  press('Finish');
  expect(followed()).toEqual([]);
});

it('follows at the end from the first position on, when the tap is what asked for it', () => {
  const { props, rerenderWith } = renderWalk({ location: { status: 'idle' } });
  press('Finish');
  fireEvent.click(locate());
  expect(props.startLocation).toHaveBeenCalled();
  expect(followed()).toEqual([]);
  rerenderWith({ location: located(9.6) });
  expect(followed()).toEqual([{ latitude: 47.5, longitude: 9.6 }]);
});
