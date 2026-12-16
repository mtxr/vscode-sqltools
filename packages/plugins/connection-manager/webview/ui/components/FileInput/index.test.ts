/** @jest-environment jsdom */
import React from 'react';
import { render, unmountComponentAtNode } from 'react-dom';
import { act } from 'react-dom/test-utils';
import { WidgetProps } from '@rjsf/core';
import sendMessage from '../../lib/messages';
import { UIAction } from '../../screens/Settings/actions';
import FileInput from './index';

jest.mock('../../lib/messages', () => jest.fn());

it('applies the selected path only to the file input that opened the dialog', () => {
  const container = document.createElement('div');
  const onSocketChange = jest.fn();
  const onCertificateChange = jest.fn();
  const socket = { id: 'socket', onChange: onSocketChange, options: {} } as unknown as WidgetProps;
  const certificate = { id: 'certificate', onChange: onCertificateChange, options: {} } as unknown as WidgetProps;

  document.body.appendChild(container);
  act(() => {
    render(React.createElement(React.Fragment, {},
      React.createElement(FileInput, socket),
      React.createElement(FileInput, certificate),
    ), container);
  });

  try {
    act(() => container.querySelector('button').click());
    expect(sendMessage).toHaveBeenCalledWith(UIAction.REQUEST_PICK_FILE, { requestId: expect.any(Number), extensions: [] });
    const [, { requestId }] = (sendMessage as jest.Mock).mock.calls[0];

    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        data: {
          action: UIAction.RESPONSE_PICK_FILE,
          payload: { requestId, path: '/server/run/pg.sock' },
        },
      }));
    });

    expect(onSocketChange).toHaveBeenCalledWith('/server/run/pg.sock');
    expect(onCertificateChange).not.toHaveBeenCalled();
  } finally {
    act(() => { unmountComponentAtNode(container); });
    container.remove();
  }
});
