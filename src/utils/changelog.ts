export type ChangeCategory = 'New' | 'Improved' | 'Fixed';

export interface ReleaseChangeItem {
  category: ChangeCategory;
  title: string;
  description: string;
}

export interface ReleaseEntry {
  version: string;
  title: string;
  date: string;
  summary: string;
  changes: ReleaseChangeItem[];
}

export const APP_VERSION = '1.2.2';

export const CHANGELOG_RELEASES: ReleaseEntry[] = [
  {
    version: '1.2.2',
    title: 'Smart Editor DX, Beautifier & Multi-Theme Workbench',
    date: '2026-11-29',
    summary:
      'Upgraded coding productivity with @codemirror/autocomplete syntax suggestions, an AST-aware Java beautifier, automatic bracket/quote pairing, 4 switchable UI & editor themes, a redesigned What\'s New dialog, and refreshed documentation.',
    changes: [
      {
        category: 'New',
        title: 'Java Syntax Autocomplete (@codemirror/autocomplete)',
        description:
          'Added context-aware Java syntax dropdown completions while typing and on Ctrl + Space—covering keywords (class, public, void, extends), snippets (sout, psvm, fori), local variables, custom class members, and JDK APIs like System.out and Scanner.',
      },
      {
        category: 'New',
        title: 'AST-Aware Java Code Beautifier',
        description:
          'Added a one-click Beautify button and Shift + Alt + F shortcut powered by @codemirror/lang-java that formats 4-space indentation, blocks, loops, generics, array initializers, and operator spacing while preserving strings and comments.',
      },
      {
        category: 'New',
        title: 'Auto-Closing Parentheses, Brackets & Quotes',
        description:
          'Automatically inserts matching (), [], {}, "", and \'\' pairs as you type, highlights matching brackets, and deletes empty pairs together on Backspace.',
      },
      {
        category: 'New',
        title: '4 Workbench & CodeMirror Themes',
        description:
          'Added a persistent theme selector (Obsidian Dark, Daylight Light, Arctic Midnight, and Monokai Ember) syncing all workbench panels, badges, execution arrows, and editor syntax colors.',
      },
      {
        category: 'Improved',
        title: 'Custom Themed Dropdown Menus & Hover Tooltips',
        description:
          'Replaced native OS select dropdowns (Theme, Java Preset, Playback Speed) and browser title popups with custom theme-matched dropdown menus and floating hover tooltips showing formatted hints and keyboard shortcut chips.',
      },
      {
        category: 'Improved',
        title: 'Redesigned What\'s New Modal & Refreshed Docs',
        description:
          'Rebuilt WhatsNewModal with highlight summary cards, category filters, and an expandable Full Changelog history tab, plus added CHANGELOG.md and refreshed README.md.',
      },
      {
        category: 'Fixed',
        title: 'Collection Bulk Operations (addAll) & Runtime Stack Lines',
        description:
          'Added addAll, containsAll, removeAll, and retainAll across PriorityQueue, List, Set, Stack, and Queue (preserving comparator sorting), Map.putAll / HashMap copy constructor, and accurate line numbers on RuntimeError stack traces.',
      },
    ],
  },
  {
    version: '1.2.1',
    title: 'Official JavaViz Logo & Branding',
    date: '2026-11-29',
    summary:
      'Added the custom circular JavaViz application logo across the header, About guide, release notes, and browser tab favicon.',
    changes: [
      {
        category: 'New',
        title: 'Custom JavaViz Application Logo & Favicon',
        description:
          'Moved the brand logo into public/javaviz-logo.png and src/assets/javaviz-logo.png and integrated it across the toolbar, About modal, and What\'s New popup.',
      },
      {
        category: 'Fixed',
        title: 'MemoryStage Resizer Cleanup',
        description:
          'Cleaned up duplicate divider/state blocks in MemoryStage so Stack/Heap resizing and arrow tracking stay crisp.',
      },
    ],
  },
  {
    version: '1.2.0',
    title: 'Walkthrough, About Guide, Resizable Panes & Session Save',
    date: '2026-11-29',
    summary:
      'Major usability update with interactive onboarding, full multi-pane resizing, collapsible console dock, cleaner heap/flow output, and automatic session persistence.',
    changes: [
      {
        category: 'New',
        title: 'About Guide & Version Release Notes',
        description:
          'Added the About usage guide beside Tutorial plus clickable version info and automatic What\'s New popup whenever new changes ship.',
      },
      {
        category: 'New',
        title: 'First-Time User Quick Tour',
        description:
          'Interactive 5-step walkthrough highlighting Controls, Source Editor, Control Flow, Memory, and Scanner Console without blurring focused panels.',
      },
      {
        category: 'New',
        title: 'Resize Every Workspace Divider',
        description:
          'Added drag handles between Control Flow and Memory, Call Stack and Heap, and the Bottom Console Dock (double-click any divider to reset).',
      },
      {
        category: 'New',
        title: 'Hide / Show Bottom Console Bar',
        description:
          'Toggle or collapse the bottom Console dock cleanly from the Execution bar or dock header, with a waiting-input badge when Scanner pauses.',
      },
      {
        category: 'New',
        title: 'Full Local Session Persistence',
        description:
          'Automatically saves active preset, Java edits, stdin input, breakpoints, execution step, layout mode, and custom pane sizes to localStorage with a Revert button.',
      },
      {
        category: 'Fixed',
        title: 'Cleaner Visualization & Call Stack Scrolling',
        description:
          'Hid System.out print statements from Control Flow and unreferenced print formatting strings from Heap by default, and fixed stack frame scroll clipping.',
      },
    ],
  },
  {
    version: '1.1.0',
    title: 'Obsidian Design Language & Tailwind CSS v4',
    date: '2026-11-28',
    summary:
      'Redesigned the workbench around obsidian surfaces, violet/emerald/amber execution indicators, vertical Stack-over-Heap cards, and a full-width bottom dock.',
    changes: [
      {
        category: 'Improved',
        title: 'Obsidian & Violet Workbench Theme',
        description:
          'Migrated styling to Tailwind CSS v4 with high-contrast dark surfaces, violet execution markers, and milestone timeline dots.',
      },
      {
        category: 'Improved',
        title: 'Unified Bottom Console, Variables & Events Dock',
        description:
          'Combined stdout/stderr Console, flat Variables table, and clickable Events flame strip into one docked panel.',
      },
    ],
  },
  {
    version: '1.0.0',
    title: 'JavaViz Initial Release',
    date: '2026-11-28',
    summary:
      'Launched browser-based Java step-by-step interpreter with AST blocks, heap object graph, SVG pointers, and Scanner(System.in) interaction.',
    changes: [
      {
        category: 'New',
        title: 'In-Browser Java VM & Draggable Heap Graph',
        description:
          'Added deterministic step snapshots, interactive CodeMirror 6 breakpoints, draggable Heap cards, animated SVG pointer arrows, and interactive Scanner prompts.',
      },
    ],
  },
];
