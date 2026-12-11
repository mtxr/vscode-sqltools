import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CellValue } from './index';

describe('CellValue', () => {
  it('renders a line of content for an empty string without displaying text', () => {
    expect(renderToStaticMarkup(React.createElement(CellValue, { value: '' }))).toBe('\u00a0');
  });
});
