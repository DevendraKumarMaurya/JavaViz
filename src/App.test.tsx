import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { EditorView } from '@codemirror/view';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { disposeJavaWasmRuntime } from './engine';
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
  disposeJavaWasmRuntime();
  delete (window as unknown as { JavaWasm?: unknown }).JavaWasm;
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

    // Footer toggle also shows "Hide Console" when console is open
    const hideFromFooter = screen.getByRole('button', { name: 'Hide console' });
    expect(hideFromFooter.textContent).toContain('Hide Console');
    fireEvent.click(hideFromFooter);
    expect(screen.queryByTestId('console-output')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show bottom console bar' })).toBeTruthy();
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
    expect(screen.getByRole('button', { name: 'Open version and changelog' }).textContent).toBe('v1.3.0');
    const whatsNewDialog = screen.getByRole('dialog', { name: 'Version info and changelog' });
    expect(whatsNewDialog).toBeTruthy();
    expect(within(whatsNewDialog).getByText(/Latest Release · v1\.3\.0/)).toBeTruthy();
    expect(
      within(whatsNewDialog).getByText('Auto Dual-Engine Execution Mode (Visual VM -> OpenJDK Wasm)'),
    ).toBeTruthy();
    expect(within(whatsNewDialog).getByText('OpenJDK 25 javac + TeaVM WasmGC')).toBeTruthy();

    // Switch to Full Changelog tab and inspect older version history (v1.2.2 and v1.2.1)
    const historyTab = within(whatsNewDialog).getByRole('tab', { name: /Full Changelog/i });
    fireEvent.click(historyTab);
    const v122Btn = within(whatsNewDialog).getByRole('button', { name: /v1\.2\.2/ });
    fireEvent.click(v122Btn);
    expect(within(whatsNewDialog).getByText('Custom Themed Dropdown Menus & Hover Tooltips')).toBeTruthy();

    // Return to Highlights tab and dismiss
    fireEvent.click(within(whatsNewDialog).getByRole('tab', { name: /v1\.3\.0 Highlights/i }));
    fireEvent.click(within(whatsNewDialog).getByRole('button', { name: /Got it/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Version info and changelog' })).toBeNull();
    });
    expect(window.localStorage.getItem('javaviz:last-seen-version')).toBe('1.3.0');
    returningRender.unmount();

    // Reloading on the same version does not auto-pop again, but can be reopened via the version badge
    render(<App />);
    expect(screen.queryByRole('dialog', { name: 'Version info and changelog' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Open version and changelog' }));
    expect(screen.getByRole('dialog', { name: 'Version info and changelog' })).toBeTruthy();
  });

  it('triggers syntax dropdown suggestions with Ctrl+Space, navigates options, and accepts with Tab without ghost text', async () => {
    window.localStorage.setItem('javaviz:tutorial-seen', '1');
    window.localStorage.setItem('javaviz:last-seen-version', '1.3.0');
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
    window.localStorage.setItem('javaviz:last-seen-version', '1.3.0');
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
    window.localStorage.setItem('javaviz:last-seen-version', '1.3.0');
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
    window.localStorage.setItem('javaviz:last-seen-version', '1.3.0');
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
    window.localStorage.setItem('javaviz:last-seen-version', '1.3.0');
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
    window.localStorage.setItem('javaviz:last-seen-version', '1.3.0');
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
    window.localStorage.setItem('javaviz:last-seen-version', '1.3.0');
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

  it('switches to OpenJDK 25 Wasm engine mode, compiles code, shows output, and switches back', async () => {
    window.localStorage.setItem('javaviz:tutorial-seen', '1');
    window.localStorage.setItem('javaviz:last-seen-version', '1.3.0');

    const runSpy = vi.fn(async (_source: string, opts?: { input?: string; mainClass?: string }) => ({
      ok: true,
      output: `wasm:${opts?.mainClass}`,
      stdout: `wasm:${opts?.mainClass}\n`,
      stderr: '',
      error: '',
      exitCode: 0,
      compileMs: 42,
      generateMs: 19,
      runMs: 7,
    }));

    window.JavaWasm = {
      createRuntime: vi.fn(async () => ({
        run: runSpy,
        on: () => () => {},
        destroy: vi.fn(),
      })) as never,
    };

    render(<App />);

    selectCustomOption('Select execution engine', /OpenJDK 25/);

    const wasmStage = await screen.findByTestId('wasm-stage-output');
    expect(wasmStage.textContent).toContain('wasm:Main');
    expect(screen.getAllByText(/javac 42ms/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/run 7ms/).length).toBeGreaterThanOrEqual(1);

    const consoleBody = screen.getByTestId('console-output');
    expect(consoleBody.textContent).toContain('wasm:Main');
    expect(runSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Back to Visual VM' }));
    await waitFor(() => {
      expect(screen.getByTestId('step-counter').textContent).toMatch(/^Step 1 \/ \d+/);
    });
  });

  it('offers one-click OpenJDK Wasm fallback on Visual VM errors and passes Scanner stdin', async () => {
    window.localStorage.setItem('javaviz:tutorial-seen', '1');
    window.localStorage.setItem('javaviz:last-seen-version', '1.3.0');

    const runSpy = vi.fn(async (_source: string, opts?: { input?: string; mainClass?: string }) => {
      const token = (opts?.input ?? '').trim();
      return {
        ok: true,
        output: `Sorted:${token}`,
        stdout: `Sorted:${token}\n`,
        stderr: '',
        error: '',
        exitCode: 0,
        compileMs: 55,
        generateMs: 25,
        runMs: 5,
      };
    });

    window.JavaWasm = {
      createRuntime: vi.fn(async () => ({
        run: runSpy,
        on: () => () => {},
        destroy: vi.fn(),
      })) as never,
    };

    const { container } = render(<App />);
    // Pin explicit Visual VM mode so its error alert shows the manual Wasm fallback button
    selectCustomOption('Select execution engine', /Visual VM \(Step Debugger\)/);

    const cmContent = container.querySelector('.cm-content') as HTMLElement | null;
    const view = EditorView.findFromDOM(cmContent!);
    expect(view).toBeTruthy();

    // Introduce a syntax construct Visual VM rejects so its alert banner + Wasm fallback renders
    const codeWithSyntaxError = `import java.util.*;
public class Main {
  public static void main(String[] args) {
    Scanner sc = new Scanner(System.in);
    int broken = ;
    System.out.println(sc.next());
  }
}`;
    view!.dispatch({
      changes: { from: 0, to: view!.state.doc.length, insert: codeWithSyntaxError },
    });

    await screen.findByText('Modified');
    fireEvent.click(screen.getByRole('button', { name: 'Reset trace' }));

    const fallbackBtn = await screen.findByRole('button', {
      name: /Compile & Run with OpenJDK \(Wasm\)/i,
    });
    fireEvent.click(fallbackBtn);

    const wasmStage = await screen.findByTestId('wasm-stage-output');
    expect(wasmStage.textContent).toContain('Sorted:');

    const inputField = screen.getByLabelText('User input for Scanner') as HTMLInputElement;
    fireEvent.change(inputField, { target: { value: 'tree' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => {
      expect(screen.getByTestId('wasm-stage-output').textContent).toContain('Sorted:tree');
    });
  });

  it('auto-falls back to OpenJDK Wasm when Visual VM fails, then returns to old engine when runnable', async () => {
    window.localStorage.setItem('javaviz:tutorial-seen', '1');
    window.localStorage.setItem('javaviz:last-seen-version', '1.3.0');

    const snap = JSON.stringify({
      line: 3,
      kind: 'output',
      title: 'System.out.print',
      detail: 'auto-wasm-ok',
      io: { s: 'out', t: 'auto-wasm-ok\n' },
      frames: [
        {
          id: 'fr-1',
          methodName: 'main',
          className: 'Main',
          signature: 'main(String[])',
          isStatic: true,
          isConstructor: false,
          depth: 0,
          thisRef: null,
          scopes: [{ id: 'sc-1', kind: 'method', label: 'main()', variables: [] }],
        },
      ],
      heap: [],
    });

    const runSpy = vi.fn(async () => ({
      ok: true,
      output: '',
      stdout: `__VIZ__:${snap}\n`,
      stderr: '',
      error: '',
      exitCode: 0,
      compileMs: 30,
      generateMs: 15,
      runMs: 3,
    }));

    window.JavaWasm = {
      createRuntime: vi.fn(async () => ({
        run: runSpy,
        on: () => () => {},
        destroy: vi.fn(),
      })) as never,
    };

    const { container } = render(<App />);
    const engineTrigger = screen.getByRole('button', { name: 'Select execution engine' });
    expect(engineTrigger.getAttribute('data-value')).toBe('auto');
    expect(engineTrigger.textContent).toContain('Auto (VM)');
    expect(runSpy).not.toHaveBeenCalled();

    const cmContent = container.querySelector('.cm-content') as HTMLElement | null;
    const view = EditorView.findFromDOM(cmContent!);
    const unsupportedCode = `public class Main {
  public static void main(String[] args) {
    String x = "hi";
    System.out.println(x.nonExistentInVisualVm());
  }
}`;
    view!.dispatch({
      changes: { from: 0, to: view!.state.doc.length, insert: unsupportedCode },
    });
    await screen.findByText('Modified');
    fireEvent.click(screen.getByRole('button', { name: 'Reset trace' }));

    await waitFor(() => {
      expect(runSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText('AUTO · WASM TRACE')).toBeTruthy();
      expect(screen.getByTestId('console-output').textContent).toContain('auto-wasm-ok');
    });

    // Selecting code supported by Visual VM automatically uses Visual VM again without calling Wasm
    selectCustomOption('Select Java preset', /Recursive Fibonacci/);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Select execution engine' }).textContent).toContain(
        'Auto (VM)',
      );
      expect(screen.getByText('LIVE')).toBeTruthy();
    });
    expect(runSpy).toHaveBeenCalledTimes(1);
  });

  it('visualizes OpenJDK 25 Wasm execution step-by-step across Control Flow, Stack, Heap, and Console', async () => {
    window.localStorage.setItem('javaviz:tutorial-seen', '1');
    window.localStorage.setItem('javaviz:last-seen-version', '1.3.0');

    const snap1 = JSON.stringify({
      line: 4,
      kind: 'var-declare',
      title: 'Declare PriorityQueue pq',
      detail: 'Line 4',
      frames: [
        {
          id: 'fr-1',
          methodName: 'main',
          className: 'Main',
          signature: 'main(String[])',
          isStatic: true,
          isConstructor: false,
          depth: 0,
          thisRef: null,
          scopes: [
            {
              id: 'sc-1',
              kind: 'method',
              label: 'main()',
              variables: [
                {
                  name: 'pq',
                  declaredType: 'PriorityQueue<Character>',
                  value: { kind: 'ref', heapId: '#1', typeHint: 'PriorityQueue' },
                },
              ],
            },
          ],
        },
      ],
      heap: [
        {
          id: '#1',
          kind: 'queue',
          className: 'PriorityQueue',
          elements: [{ kind: 'primitive', type: 'char', value: 'e' }],
        },
      ],
    });

    const snap2 = JSON.stringify({
      line: 5,
      kind: 'output',
      title: 'System.out.print',
      detail: 'eert',
      io: { s: 'out', t: 'eert\n' },
      frames: [
        {
          id: 'fr-1',
          methodName: 'main',
          className: 'Main',
          signature: 'main(String[])',
          isStatic: true,
          isConstructor: false,
          depth: 0,
          thisRef: null,
          scopes: [
            {
              id: 'sc-1',
              kind: 'method',
              label: 'main()',
              variables: [
                {
                  name: 'pq',
                  declaredType: 'PriorityQueue<Character>',
                  value: { kind: 'ref', heapId: '#1', typeHint: 'PriorityQueue' },
                },
              ],
            },
          ],
        },
      ],
      heap: [
        {
          id: '#1',
          kind: 'queue',
          className: 'PriorityQueue',
          elements: [
            { kind: 'primitive', type: 'char', value: 'e' },
            { kind: 'primitive', type: 'char', value: 'r' },
          ],
        },
      ],
    });

    window.JavaWasm = {
      createRuntime: vi.fn(async () => ({
        run: vi.fn(async () => ({
          ok: true,
          output: '',
          stdout: `__VIZ__:${snap1}\n__VIZ__:${snap2}\n`,
          stderr: '',
          error: '',
          exitCode: 0,
          compileMs: 88,
          generateMs: 41,
          runMs: 6,
        })),
        on: () => () => {},
        destroy: vi.fn(),
      })) as never,
    };

    render(<App />);
    selectCustomOption('Select execution engine', /OpenJDK 25/);

    await waitFor(() => {
      expect(screen.getByText('WASM TRACE')).toBeTruthy();
      expect(screen.getByTestId('step-counter').textContent).toBe('Step 1 / 2');
    });

    expect(screen.getByLabelText('JVM Heap Memory').textContent).toContain('PriorityQueue');

    fireEvent.click(screen.getByRole('button', { name: 'Step Forward' }));
    await waitFor(() => {
      expect(screen.getByTestId('step-counter').textContent).toBe('Step 2 / 2');
      expect(screen.getByTestId('console-output').textContent).toContain('eert');
    });

    // Can still switch between trace visualizer and JDK raw output summary card
    fireEvent.click(screen.getByRole('button', { name: 'JDK Output' }));
    expect(await screen.findByTestId('wasm-stage-output')).toBeTruthy();
    expect(screen.getByTestId('wasm-stage-output').textContent).toContain('eert');

    fireEvent.click(screen.getByRole('button', { name: /Visualize Steps \(2\)/i }));
    await waitFor(() => {
      expect(screen.getByLabelText('JVM Heap Memory')).toBeTruthy();
    });
  });

  it('reuses cached Wasm result from localStorage on engine switch and reload when code and stdin are unchanged', async () => {
    window.localStorage.setItem('javaviz:tutorial-seen', '1');
    window.localStorage.setItem('javaviz:last-seen-version', '1.3.0');

    const runSpy = vi.fn(async (_source: string, opts?: { input?: string; mainClass?: string }) => ({
      ok: true,
      output: `cached:${opts?.mainClass}`,
      stdout: `cached:${opts?.mainClass}\n`,
      stderr: '',
      error: '',
      exitCode: 0,
      compileMs: 31,
      generateMs: 14,
      runMs: 4,
    }));

    window.JavaWasm = {
      createRuntime: vi.fn(async () => ({
        run: runSpy,
        on: () => () => {},
        destroy: vi.fn(),
      })) as never,
    };

    const firstMount = render(<App />);

    // First switch to OpenJDK 25 runs Wasm once and persists result to localStorage
    selectCustomOption('Select execution engine', /OpenJDK 25/);
    const wasmStage = await screen.findByTestId('wasm-stage-output');
    expect(wasmStage.textContent).toContain('cached:Main');
    expect(runSpy).toHaveBeenCalledTimes(1);

    // Switch back to Visual VM without editing code or stdin, then return to OpenJDK 25 -> cache hit!
    selectCustomOption('Select execution engine', /Visual VM \(Step Debugger\)/);
    expect(screen.getByTestId('step-counter').textContent).toMatch(/^Step 1 \/ \d+/);

    selectCustomOption('Select execution engine', /OpenJDK 25/);
    expect(await screen.findByTestId('wasm-stage-output')).toBeTruthy();
    expect(screen.getByTestId('wasm-stage-output').textContent).toContain('cached:Main');
    expect(runSpy).toHaveBeenCalledTimes(1);

    // Full reload with unchanged code/stdin restores cached OpenJDK 25 result without re-running
    firstMount.unmount();
    render(<App />);
    expect(screen.getByRole('button', { name: 'Select execution engine' }).getAttribute('data-value')).toBe(
      'wasm',
    );
    expect(screen.getByTestId('wasm-stage-output').textContent).toContain('cached:Main');
    expect(runSpy).toHaveBeenCalledTimes(1);
  });

  it('uses compact fixed-width Call Stack blocks and lets users resize and reset inner block width', () => {
    window.localStorage.setItem('javaviz:tutorial-seen', '1');
    window.localStorage.setItem('javaviz:last-seen-version', '1.3.0');

    const firstMount = render(<App />);

    const mainBlock = document.querySelector('[data-stack-block="frame-1"]') as HTMLElement | null;
    expect(mainBlock).toBeTruthy();
    expect(mainBlock!.style.width).toBe('310px');
    expect(mainBlock!.style.maxWidth).toBe('100%');
    expect(screen.queryByRole('button', { name: /Reset Sizes/i })).toBeNull();

    const widthHandle = screen.getByRole('separator', { name: /Resize main.*block width/i });
    fireEvent.pointerDown(widthHandle, { clientX: 310, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 430, clientY: 100 });
    fireEvent.pointerUp(window);

    expect(mainBlock!.style.width).toBe('430px');
    expect(screen.getByRole('button', { name: /Reset Sizes/i })).toBeTruthy();

    // Persists custom inner block width across reloads
    firstMount.unmount();
    render(<App />);
    const restoredBlock = document.querySelector('[data-stack-block="frame-1"]') as HTMLElement | null;
    expect(restoredBlock).toBeTruthy();
    expect(restoredBlock!.style.width).toBe('430px');

    // Double-clicking the handle (or clicking Reset Sizes) restores default fixed width
    fireEvent.doubleClick(screen.getByRole('separator', { name: /Resize main.*block width/i }));
    expect(restoredBlock!.style.width).toBe('310px');
    expect(screen.queryByRole('button', { name: /Reset Sizes/i })).toBeNull();
  });
});
