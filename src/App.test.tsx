import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import App from './App';

beforeAll(() => {
  if (typeof Range !== 'undefined') {
    Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] } as any);
    Range.prototype.getBoundingClientRect = () =>
      ({ x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, toJSON: () => ({}) } as DOMRect);
  }
});

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe('JavaViz React Playground', () => {
  it('renders the visualizer and steps through execution', () => {
    render(<App />);

    expect(screen.getByText('javaviz')).toBeTruthy();
    const counter = screen.getByTestId('step-counter');
    expect(counter.textContent).toMatch(/^Step 1 \/ \d+/);

    // Step forward
    const nextBtn = screen.getByRole('button', { name: 'Step Forward' });
    fireEvent.click(nextBtn);
    expect(counter.textContent).toMatch(/^Step 2 \/ \d+/);

    // Jump to end and check coalesced console output
    const endBtn = screen.getByRole('button', { name: 'Jump to End' });
    fireEvent.click(endBtn);
    const consoleBody = screen.getByTestId('console-output');
    expect(consoleBody.textContent).toContain('Original: 10 -> 20 -> 30');
    expect(consoleBody.textContent).toContain('Reversed: 30 -> 20 -> 10');
  });

  it('switches presets cleanly and updates execution trace', () => {
    render(<App />);

    const select = screen.getByLabelText('Select Java preset') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'recursion-fib' } });

    const endBtn = screen.getByRole('button', { name: 'Jump to End' });
    fireEvent.click(endBtn);

    const consoleBody = screen.getByTestId('console-output');
    expect(consoleBody.textContent).toContain('fib(5) = 5');
  });

  it('shows interactive user input field for Scanner and advances step-by-step on submit', () => {
    render(<App />);

    const select = screen.getByLabelText('Select Java preset') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'scanner-input' } });

    const inputField = screen.getByLabelText('User input for Scanner') as HTMLInputElement;
    const sendBtn = screen.getByRole('button', { name: 'Send' });
    expect(screen.getByText(/Waiting for nextLine\(\) · line 8/)).toBeTruthy();

    fireEvent.change(inputField, { target: { value: 'Alice' } });
    fireEvent.click(sendBtn);
    expect(screen.getByText(/Waiting for nextInt\(\) · line 11/)).toBeTruthy();

    fireEvent.change(inputField, { target: { value: '15' } });
    fireEvent.click(sendBtn);
    expect(screen.getByText(/Waiting for nextInt\(\) · line 14/)).toBeTruthy();

    fireEvent.change(inputField, { target: { value: '27' } });
    fireEvent.click(sendBtn);

    const consoleBody = screen.getByTestId('console-output');
    expect(consoleBody.textContent).toContain('Hi Alice! 15 + 27 = 42');
  });

  it('supports interactive heap card pinning and focus clearing', () => {
    render(<App />);

    const endBtn = screen.getByRole('button', { name: 'Jump to End' });
    fireEvent.click(endBtn);

    const heapPanel = screen.getByLabelText('JVM Heap Memory');
    expect(heapPanel.textContent).toContain('3 objects');
    expect(heapPanel.textContent).not.toContain('"10 -> "');
    expect(heapPanel.textContent).not.toContain('"30 -> "');

    const nodeCard = document.querySelector('[data-heap-card="#2"]') as HTMLElement | null;
    expect(nodeCard).toBeTruthy();
    fireEvent.click(nodeCard!);
    expect(screen.getByText(/Focused #2/)).toBeTruthy();

    fireEvent.click(screen.getByText(/Focused #2/));
    expect(screen.queryByText(/Focused #2/)).toBeNull();
  });

  it('renders interactive execution blocks, jumps to steps on click, and switches layout tabs', () => {
    render(<App />);

    const blocksPanel = screen.getByLabelText('Interactive Execution Blocks');
    expect(blocksPanel.textContent).not.toContain('System.out.print');
    expect(blocksPanel.textContent).not.toContain('System.out.println');
    expect(screen.getByText('CONTROL FLOW')).toBeTruthy();
    expect(screen.getAllByText('WHILE LOOP').length).toBe(2);

    // Clicking a block inside main jumps execution step to that statement
    const counter = screen.getByTestId('step-counter');
    const printBlock = screen.getAllByText(/printList\(head\)/)[0];
    fireEvent.click(printBlock);
    expect(counter.textContent).not.toMatch(/^Step 1 \/ \d+/);

    // Switch to Blocks Flow only, then Stack & Heap only, then back to split
    fireEvent.click(screen.getByRole('tab', { name: 'Blocks Flow' }));
    expect(screen.queryByLabelText('JVM Heap Memory')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Stack & Heap' }));
    expect(screen.queryByLabelText('Interactive Execution Blocks')).toBeNull();
    expect(screen.getByLabelText('JVM Heap Memory')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Blocks + Memory' }));
    expect(screen.getByLabelText('Interactive Execution Blocks')).toBeTruthy();
    expect(screen.getByLabelText('JVM Heap Memory')).toBeTruthy();
  });

  it('shows first-time user tutorial on initial visit, supports stepping, persistence, and reopen', () => {
    window.localStorage.removeItem('javaviz:tutorial-seen');
    const firstRender = render(<App />);

    expect(screen.getByRole('dialog', { name: 'First-time user tutorial' })).toBeTruthy();
    expect(screen.getByTestId('tutorial-step-indicator').textContent).toBe('1 / 5');
    expect(screen.getByText('Write Java or Pick a Preset')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));
    expect(screen.getByTestId('tutorial-step-indicator').textContent).toBe('2 / 5');
    expect(screen.getByText('Source Editor & Breakpoints')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));
    expect(screen.getByTestId('tutorial-step-indicator').textContent).toBe('5 / 5');
    expect(screen.getByText('Scanner Input & Console Dock')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Try Scanner Demo/i }));
    expect(window.localStorage.getItem('javaviz:tutorial-seen')).toBe('1');
    expect(screen.getByText(/Waiting for nextLine\(\) · line 8/)).toBeTruthy();
    firstRender.unmount();

    render(<App />);
    expect(screen.queryByRole('dialog', { name: 'First-time user tutorial' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Open tutorial' }));
    expect(screen.getByRole('dialog', { name: 'First-time user tutorial' })).toBeTruthy();
    expect(screen.getByTestId('tutorial-step-indicator').textContent).toBe('1 / 5');
  });

  it('persists full workspace instance to localStorage and restores it on reload', () => {
    const first = render(<App />);

    // Dismiss initial tutorial, switch preset, supply Scanner input, adjust layout & speed
    fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }));
    fireEvent.change(screen.getByLabelText('Select Java preset'), {
      target: { value: 'scanner-input' },
    });

    const inputField = screen.getByLabelText('User input for Scanner') as HTMLInputElement;
    const sendBtn = screen.getByRole('button', { name: 'Send' });
    fireEvent.change(inputField, { target: { value: 'Bob' } });
    fireEvent.click(sendBtn);

    fireEvent.change(screen.getByLabelText('Playback speed'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Blocks Flow' }));

    const savedStepText = screen.getByTestId('step-counter').textContent;
    expect(screen.getByText('Saved locally')).toBeTruthy();
    first.unmount();

    // Simulate reload: new <App /> instance reads directly from localStorage
    render(<App />);
    expect(screen.queryByRole('dialog', { name: 'First-time user tutorial' })).toBeNull();
    expect((screen.getByLabelText('Select Java preset') as HTMLSelectElement).value).toBe('scanner-input');
    expect((screen.getByLabelText('Playback speed') as HTMLSelectElement).value).toBe('2');
    expect(screen.getByTestId('step-counter').textContent).toBe(savedStepText);
    expect(screen.getByText(/Waiting for nextInt\(\) · line 11/)).toBeTruthy();
    expect(screen.queryByLabelText('JVM Heap Memory')).toBeNull();
  });

  it('can hide and show the bottom console bar and persists preference', () => {
    const first = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }));

    expect(screen.getByTestId('console-output')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Hide bottom console bar' }));
    expect(screen.queryByTestId('console-output')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show bottom console bar' })).toBeTruthy();
    first.unmount();

    render(<App />);
    expect(screen.queryByTestId('console-output')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Show bottom console bar' }));
    expect(screen.getByTestId('console-output')).toBeTruthy();
  });

  it('provides resize separators for all split panels including Control Flow / Memory, Stack / Heap, and Console', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }));

    expect(screen.getByRole('separator', { name: 'Resize editor and visualization panels' })).toBeTruthy();
    expect(screen.getByRole('separator', { name: 'Resize Control Flow and Memory panels' })).toBeTruthy();
    expect(screen.getByRole('separator', { name: 'Resize Call Stack and Heap panels' })).toBeTruthy();
    expect(screen.getByRole('separator', { name: 'Resize bottom console height' })).toBeTruthy();
  });

  it('opens About guide beside Tutorial button and can replay Quick Tour', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }));

    fireEvent.click(screen.getByRole('button', { name: 'Open about guide' }));
    const aboutDialog = screen.getByRole('dialog', { name: 'About JavaViz and usage guide' });
    expect(aboutDialog).toBeTruthy();
    expect(screen.getByText('About JavaViz')).toBeTruthy();
    expect(screen.getByText(/What is this\?/i)).toBeTruthy();
    expect(screen.getByText(/How to Use It/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Replay Quick Tour/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'About JavaViz and usage guide' })).toBeNull();
    });
    expect(screen.getByRole('dialog', { name: 'First-time user tutorial' })).toBeTruthy();
  });

  it('displays version info and automatically pops up What\'s New once per version for users', async () => {
    // Returning user on older/unrecorded version should see the What's New release notes automatically
    window.localStorage.setItem('javaviz:tutorial-seen', '1');
    const returningRender = render(<App />);

    expect(screen.getByAltText('JavaViz logo')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open version and changelog' }).textContent).toBe('v1.2.1');
    expect(screen.getByRole('dialog', { name: 'Version info and changelog' })).toBeTruthy();
    expect(screen.getByText(/Latest Release · v1\.2\.1/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Got it/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Version info and changelog' })).toBeNull();
    });
    expect(window.localStorage.getItem('javaviz:last-seen-version')).toBe('1.2.1');
    returningRender.unmount();

    // Reloading on the same version does not auto-pop again, but can be reopened via the version badge
    render(<App />);
    expect(screen.queryByRole('dialog', { name: 'Version info and changelog' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Open version and changelog' }));
    expect(screen.getByRole('dialog', { name: 'Version info and changelog' })).toBeTruthy();
  });
});
