import { render, screen } from '@testing-library/react';
import App from './App';

test('renders YTxDownloader heading', () => {
  render(<App />);
  const headingElement = screen.getByText(/YTxDownloader/i);
  expect(headingElement).toBeInTheDocument();
});
