import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { EditorView } from '@codemirror/view';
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

function selectCustomOption(triggerLabel: string, optionName: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name: triggerLabel }));
  const listbox = screen.getByRole('listbox', { name: `${triggerLabel} options` });
  fireEvent.click(within(listbox).getByRole('option', { name: optionName }));
}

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

    selectCustomOption('Select Java preset', /Recursive Fibonacci/);

    const endBtn = screen.getByRole('button', { name: 'Jump to End' });
    fireEvent.click(endBtn);

    const consoleBody = screen.getByTestId('console-output');
    expect(consoleBody.textContent).toContain('fib(5) = 5');
  });

  it('shows interactive user input field for Scanner and advances step-by-step on submit', () => {
    render(<App />);

    selectCustomOption('Select Java preset', /Scanner User Input/);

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
    selectCustomOption('Select Java preset', /Scanner User Input/);

    const inputField = screen.getByLabelText('User input for Scanner') as HTMLInputElement;
    const sendBtn = screen.getByRole('button', { name: 'Send' });
    fireEvent.change(inputField, { target: { value: 'Bob' } });
    fireEvent.click(sendBtn);

    selectCustomOption('Playback speed', /^2x$/);
    fireEvent.click(screen.getByRole('tab', { name: 'Blocks Flow' }));

    const savedStepText = screen.getByTestId('step-counter').textContent;
    expect(screen.getByText('Saved locally')).toBeTruthy();
    first.unmount();

    // Simulate reload: new <App /> instance reads directly from localStorage
    render(<App />);
    expect(screen.queryByRole('dialog', { name: 'First-time user tutorial' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Select Java preset' }).getAttribute('data-value')).toBe('scanner-input');
    expect(screen.getByRole('button', { name: 'Playback speed' }).getAttribute('data-value')).toBe('2');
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
    expect(screen.getByRole('button', { name: 'Open version and changelog' }).textContent).toBe('v1.2.2');
    const whatsNewDialog = screen.getByRole('dialog', { name: 'Version info and changelog' });
    expect(whatsNewDialog).toBeTruthy();
    expect(within(whatsNewDialog).getByText(/Latest Release · v1\.2\.2/)).toBeTruthy();
    expect(within(whatsNewDialog).getByText('Custom Themed Dropdown Menus & Hover Tooltips')).toBeTruthy();

    // Switch to Full Changelog tab and inspect older version history
    const historyTab = within(whatsNewDialog).getByRole('tab', { name: /Full Changelog/i });
    fireEvent.click(historyTab);
    const v121Btn = within(whatsNewDialog).getByRole('button', { name: /v1\.2\.1/ });
    fireEvent.click(v121Btn);
    expect(within(whatsNewDialog).getByText('Custom JavaViz Application Logo & Favicon')).toBeTruthy();

    // Return to Highlights tab and dismiss
    fireEvent.click(within(whatsNewDialog).getByRole('tab', { name: /v1\.2\.2 Highlights/i }));
    fireEvent.click(within(whatsNewDialog).getByRole('button', { name: /Got it/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Version info and changelog' })).toBeNull();
    });
    expect(window.localStorage.getItem('javaviz:last-seen-version')).toBe('1.2.2');
    returningRender.unmount();

    // Reloading on the same version does not auto-pop again, but can be reopened via the version badge
    render(<App />);
    expect(screen.queryByRole('dialog', { name: 'Version info and changelog' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Open version and changelog' }));
    expect(screen.getByRole('dialog', { name: 'Version info and changelog' })).toBeTruthy();
  });

  it('triggers syntax dropdown suggestions with Ctrl+Space, navigates options, and accepts with Tab without ghost text', async () => {
    window.localStorage.setItem('javaviz:tutorial-seen', '1');
    window.localStorage.setItem('javaviz:last-seen-version', '1.2.2');
    const { container } = render(<App />);

    const cmContent = container.querySelector('.cm-content') as HTMLElement | null;
    expect(cmContent).toBeTruthy();
    const view = EditorView.findFromDOM(cmContent!);
    expect(view).toBeTruthy();
    const rawDocBefore = view!.state.doc.toString();

    fireEvent.keyDown(cmContent!, {
      key: ' ',
      code: 'Space',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });

    const listbox = await screen.findByRole('listbox', { name: 'Completions' });
    expect(listbox).toBeTruthy();
    expect(container.querySelector('.cm-inline-ghost')).toBeNull();

    const optionsBefore = within(listbox).getAllByRole('option');
    expect(optionsBefore.length).toBeGreaterThan(1);
    expect(optionsBefore[0].getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(cmContent!, {
      key: 'ArrowDown',
      code: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    });

    await waitFor(() => {
      const optionsAfter = within(listbox).getAllByRole('option');
      expect(optionsAfter[1].getAttribute('aria-selected')).toBe('true');
    });

    fireEvent.keyDown(cmContent!, {
      key: 'Escape',
      code: 'Escape',
      bubbles: true,
      cancelable: true,
    });

    await waitFor(() => {
      expect(screen.queryByRole('listbox', { name: 'Completions' })).toBeNull();
    });

    fireEvent.keyDown(cmContent!, {
      key: ' ',
      code: 'Space',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });

    await screen.findByRole('listbox', { name: 'Completions' });

    fireEvent.keyDown(cmContent!, {
      key: 'Tab',
      code: 'Tab',
      bubbles: true,
      cancelable: true,
    });

    await waitFor(() => {
      expect(screen.queryByRole('listbox', { name: 'Completions' })).toBeNull();
      expect(view!.state.doc.toString().length).toBeGreaterThan(rawDocBefore.length);
    });
  });

  it('automatically shows Java syntax dropdown when typing `cla` and member methods after `.`', async () => {
    window.localStorage.setItem('javaviz:tutorial-seen', '1');
    window.localStorage.setItem('javaviz:last-seen-version', '1.2.2');
    const { container } = render(<App />);

    const cmContent = container.querySelector('.cm-content') as HTMLElement | null;
    expect(cmContent).toBeTruthy();
    const view = EditorView.findFromDOM(cmContent!);
    expect(view).toBeTruthy();

    // 1. Typing `cla` should automatically pop `class` in the completion dropdown
    const insertAtTop = 0;
    const prefix = 'cla';
    view!.dispatch({
      changes: { from: insertAtTop, to: insertAtTop, insert: prefix },
      selection: { anchor: insertAtTop + prefix.length },
      userEvent: 'input.type',
    });

    const claListbox = await screen.findByRole('listbox', { name: 'Completions' });
    expect(container.querySelector('.cm-inline-ghost')).toBeNull();
    const claOptions = within(claListbox).getAllByRole('option');
    expect(claOptions.some((opt) => (opt.textContent ?? '').includes('class'))).toBe(true);

    fireEvent.keyDown(cmContent!, {
      key: 'Tab',
      code: 'Tab',
      bubbles: true,
      cancelable: true,
    });

    await waitFor(() => {
      expect(screen.queryByRole('listbox', { name: 'Completions' })).toBeNull();
      expect(view!.state.doc.toString().startsWith('class')).toBe(true);
    });

    // 2. Typing `System.out.pri` inside main() should suggest `println(...)`
    const updatedDoc = view!.state.doc.toString();
    const mainIdx = updatedDoc.indexOf('public static void main');
    expect(mainIdx).toBeGreaterThan(-1);
    const braceIdx = updatedDoc.indexOf('{', mainIdx);
    const insertPos = braceIdx + 1;
    const typed = '\n    System.out.pri';

    view!.dispatch({
      changes: { from: insertPos, to: insertPos, insert: typed },
      selection: { anchor: insertPos + typed.length },
      userEvent: 'input.type',
    });

    const dotListbox = await screen.findByRole('listbox', { name: 'Completions' });
    const dotOptions = within(dotListbox).getAllByRole('option');
    expect(dotOptions.some((opt) => (opt.textContent ?? '').includes('println'))).toBe(true);

    fireEvent.keyDown(cmContent!, {
      key: 'Tab',
      code: 'Tab',
      bubbles: true,
      cancelable: true,
    });

    await waitFor(() => {
      expect(screen.queryByRole('listbox', { name: 'Completions' })).toBeNull();
      expect(view!.state.doc.toString()).toContain('System.out.println');
    });
  });

  it('beautifies unformatted Java code via Beautify button', async () => {
    window.localStorage.setItem('javaviz:tutorial-seen', '1');
    window.localStorage.setItem('javaviz:last-seen-version', '1.2.2');
    const { container } = render(<App />);

    const cmContent = container.querySelector('.cm-content') as HTMLElement | null;
    expect(cmContent).toBeTruthy();
    const view = EditorView.findFromDOM(cmContent!);
    expect(view).toBeTruthy();

    const ugly = 'public class Main{public static void main(String[]args){int x=1+2;System.out.println(x);}}';
    view!.dispatch({
      changes: { from: 0, to: view!.state.doc.length, insert: ugly },
    });

    const beautifyBtn = screen.getByRole('button', { name: 'Beautify Java code' });
    fireEvent.click(beautifyBtn);

    await waitFor(() => {
      const formatted = view!.state.doc.toString();
      expect(formatted).toContain('public class Main {\n');
      expect(formatted).toContain('    public static void main(String[] args) {\n');
      expect(formatted).toContain('        int x = 1 + 2;\n');
      expect(beautifyBtn.textContent).toContain('Beautified');
    });
  });

  it('auto-closes parentheses, brackets, and quotes and deletes empty pairs on Backspace', async () => {
    window.localStorage.setItem('javaviz:tutorial-seen', '1');
    window.localStorage.setItem('javaviz:last-seen-version', '1.2.2');
    const { container } = render(<App />);

    const cmContent = container.querySelector('.cm-content') as HTMLElement | null;
    expect(cmContent).toBeTruthy();
    const view = EditorView.findFromDOM(cmContent!);
    expect(view).toBeTruthy();

    view!.dispatch({
      changes: { from: 0, to: view!.state.doc.length, insert: 'public class Main {  }' },
      selection: { anchor: 'public class Main { '.length },
    });

    const handlers = view!.state.facet(EditorView.inputHandler);
    expect(handlers.length).toBeGreaterThan(0);

    const pos = view!.state.selection.main.head;
    const handledParen = handlers.some((fn) =>
      fn(view!, pos, pos, '(', () =>
        view!.state.update({ changes: { from: pos, to: pos, insert: '(' } }),
      ),
    );
    expect(handledParen).toBe(true);
    expect(view!.state.doc.toString()).toBe('public class Main { () }');
    expect(view!.state.selection.main.head).toBe(pos + 1);

    // Backspace deletes both open and close parentheses together
    fireEvent.keyDown(cmContent!, {
      key: 'Backspace',
      code: 'Backspace',
      bubbles: true,
      cancelable: true,
    });

    await waitFor(() => {
      expect(view!.state.doc.toString()).toBe('public class Main {  }');
    });

    // Also auto-closes double quotes
    const qPos = view!.state.selection.main.head;
    const handledQuote = handlers.some((fn) =>
      fn(view!, qPos, qPos, '"', () =>
        view!.state.update({ changes: { from: qPos, to: qPos, insert: '"' } }),
      ),
    );
    expect(handledQuote).toBe(true);
    expect(view!.state.doc.toString()).toBe('public class Main { "" }');
  });

  it('switches application and editor color themes via custom dropdown and persists choice across reloads', () => {
    window.localStorage.setItem('javaviz:tutorial-seen', '1');
    window.localStorage.setItem('javaviz:last-seen-version', '1.2.2');
    const firstRender = render(<App />);

    expect(document.documentElement.dataset.theme).toBe('obsidian');
    expect(document.querySelector('select')).toBeNull();

    selectCustomOption('Select application theme', /Daylight Light/);
    expect(document.documentElement.dataset.theme).toBe('daylight');
    expect(window.localStorage.getItem('javaviz:theme')).toBe('daylight');

    selectCustomOption('Select application theme', /Arctic Midnight/);
    expect(document.documentElement.dataset.theme).toBe('midnight');
    expect(window.localStorage.getItem('javaviz:theme')).toBe('midnight');

    firstRender.unmount();

    render(<App />);
    const restoredTrigger = screen.getByRole('button', { name: 'Select application theme' });
    expect(restoredTrigger.getAttribute('data-value')).toBe('midnight');
    expect(document.documentElement.dataset.theme).toBe('midnight');
  });

  it('exposes semantic page landmarks, primary h1 heading, and explicit logo dimensions', () => {
    window.localStorage.setItem('javaviz:tutorial-seen', '1');
    window.localStorage.setItem('javaviz:last-seen-version', '1.2.2');
    render(<App />);

    const heading = screen.getByRole('heading', { level: 1, name: 'javaviz' });
    expect(heading).toBeTruthy();

    const logo = screen.getByAltText('JavaViz logo') as HTMLImageElement;
    expect(logo.getAttribute('width')).toBe('28');
    expect(logo.getAttribute('height')).toBe('28');

    expect(screen.getByRole('main')).toBeTruthy();
    expect(screen.getByRole('contentinfo')).toBeTruthy();
  });

  it('replaces native browser title hints with custom styled hover tooltips', async () => {
    window.localStorage.setItem('javaviz:tutorial-seen', '1');
    window.localStorage.setItem('javaviz:last-seen-version', '1.2.2');
    render(<App />);

    const resizer = screen.getByRole('separator', {
      name: 'Resize Control Flow and Memory panels',
    });
    expect(resizer.getAttribute('title')).toBeTruthy();

    fireEvent.mouseOver(resizer);
    // Native title is cleared synchronously so OS browser tooltip will not appear
    expect(resizer.getAttribute('title')).toBeNull();
    expect(resizer.getAttribute('data-tooltip')).toBe(
      'Drag to resize Control Flow & Memory · Double-click to reset',
    );

    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toContain('Drag to resize Control Flow & Memory');
    expect(tooltip.textContent).toContain('Double-click to reset');

    fireEvent.pointerDown(resizer);
    await waitFor(() => {
      expect(screen.queryByRole('tooltip')).toBeNull();
    });
  });
});
