export interface CodePreset {
  id: string;
  title: string;
  category:
    | 'Console & Scanner'
    | 'Recursion'
    | 'Pointers & Heap'
    | 'Algorithms'
    | 'OOP & Classes'
    | 'Collections'
    | 'Strings & Exceptions';
  description: string;
  code: string;
  defaultStdin?: string;
}

export const JAVA_PRESETS: CodePreset[] = [
  {
    id: 'linked-list-reverse',
    title: 'Reverse Linked List',
    category: 'Pointers & Heap',
    description: 'Watch prev, curr, and next references rewire Node objects on the JVM heap.',
    code: `class Node {
    int val;
    Node next;

    Node(int val) {
        this.val = val;
        this.next = null;
    }
}

public class Main {
    public static Node reverse(Node head) {
        Node prev = null;
        Node curr = head;
        while (curr != null) {
            Node next = curr.next;
            curr.next = prev;
            prev = curr;
            curr = next;
        }
        return prev;
    }

    public static void printList(Node head) {
        Node cur = head;
        while (cur != null) {
            System.out.print(cur.val + (cur.next != null ? " -> " : ""));
            cur = cur.next;
        }
        System.out.println();
    }

    public static void main(String[] args) {
        Node head = new Node(10);
        head.next = new Node(20);
        head.next.next = new Node(30);

        System.out.print("Original: ");
        printList(head);

        head = reverse(head);

        System.out.print("Reversed: ");
        printList(head);
    }
}`,
  },
  {
    id: 'scanner-input',
    title: 'Scanner User Input',
    category: 'Console & Scanner',
    description: 'Interactive Scanner(System.in) reading strings and integers from the user input prompt.',
    code: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);

        System.out.print("Enter your name: ");
        String name = sc.nextLine();

        System.out.print("Enter first number: ");
        int a = sc.nextInt();

        System.out.print("Enter second number: ");
        int b = sc.nextInt();

        int sum = a + b;
        System.out.println("Hi " + name + "! " + a + " + " + b + " = " + sum);
    }
}`,
  },
  {
    id: 'recursion-fib',
    title: 'Recursive Fibonacci',
    category: 'Recursion',
    description: 'Explore call stack frames, parameters, and return values across recursive calls.',
    code: `public class Main {
    public static int fib(int n) {
        if (n <= 1) {
            return n;
        }
        int left = fib(n - 1);
        int right = fib(n - 2);
        return left + right;
    }

    public static void main(String[] args) {
        int n = 5;
        int result = fib(n);
        System.out.println("fib(" + n + ") = " + result);
    }
}`,
  },
  {
    id: 'binary-search',
    title: 'Binary Search',
    category: 'Algorithms',
    description: 'Step through low, mid, and high index variables searching a sorted int[] array.',
    code: `import java.util.Arrays;

public class Main {
    public static int binarySearch(int[] nums, int target) {
        int low = 0;
        int high = nums.length - 1;

        while (low <= high) {
            int mid = low + (high - low) / 2;
            if (nums[mid] == target) {
                return mid;
            } else if (nums[mid] < target) {
                low = mid + 1;
            } else {
                high = mid - 1;
            }
        }
        return -1;
    }

    public static void main(String[] args) {
        int[] data = { 4, 9, 15, 22, 31, 42, 58 };
        System.out.println("Array: " + Arrays.toString(data));
        int idx = binarySearch(data, 42);
        System.out.println("Found 42 at index: " + idx);
    }
}`,
  },
  {
    id: 'oop-inheritance',
    title: 'OOP & Polymorphism',
    category: 'OOP & Classes',
    description: 'Inspect super() constructor chaining, overridden methods, this pointers, and static counters.',
    code: `class Shape {
    static int count = 0;
    String name;

    Shape(String name) {
        this.name = name;
        count++;
    }

    double area() {
        return 0.0;
    }
}

class Circle extends Shape {
    double radius;

    Circle(double radius) {
        super("Circle");
        this.radius = radius;
    }

    @Override
    double area() {
        return Math.PI * radius * radius;
    }
}

class Rectangle extends Shape {
    double width;
    double height;

    Rectangle(double width, double height) {
        super("Rectangle");
        this.width = width;
        this.height = height;
    }

    @Override
    double area() {
        return width * height;
    }
}

public class Main {
    public static void main(String[] args) {
        Shape[] shapes = { new Circle(3.0), new Rectangle(4.0, 5.0) };
        for (Shape s : shapes) {
            System.out.printf("%s area = %.2f%n", s.name, s.area());
        }
        System.out.println("Total shapes created: " + Shape.count);
    }
}`,
  },
  {
    id: 'two-sum-hashmap',
    title: 'Two Sum (HashMap)',
    category: 'Collections',
    description: 'Visualize HashMap entries, ArrayList results, and enhanced for-loops.',
    code: `import java.util.*;

public class Main {
    public static int[] twoSum(int[] nums, int target) {
        Map<Integer, Integer> seen = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            int need = target - nums[i];
            if (seen.containsKey(need)) {
                return new int[] { seen.get(need), i };
            }
            seen.put(nums[i], i);
        }
        return new int[] {};
    }

    public static void main(String[] args) {
        int[] nums = { 2, 7, 11, 15 };
        int[] pair = twoSum(nums, 9);
        System.out.println("Pair indices: " + Arrays.toString(pair));

        List<Integer> values = new ArrayList<>();
        for (int idx : pair) {
            values.add(nums[idx]);
        }
        System.out.println("Values: " + values);
    }
}`,
  },
  {
    id: 'strings-and-exceptions',
    title: 'Strings & Try/Catch',
    category: 'Strings & Exceptions',
    description: 'Compare String pool references (== vs .equals), StringBuilder mutations, and try/catch/finally.',
    code: `public class Main {
    public static int safeDivide(int a, int b) {
        try {
            return a / b;
        } catch (ArithmeticException ex) {
            System.out.println("Caught: " + ex.getMessage());
            return 0;
        } finally {
            System.out.println("Finally block executed");
        }
    }

    public static void main(String[] args) {
        String s1 = "Java";
        String s2 = "Java";
        String s3 = new String("Java");

        System.out.println("s1 == s2: " + (s1 == s2));
        System.out.println("s1 == s3: " + (s1 == s3));
        System.out.println("s1.equals(s3): " + s1.equals(s3));

        StringBuilder sb = new StringBuilder(s1);
        sb.append("Viz");
        System.out.println("Builder: " + sb.toString());

        int res = safeDivide(10, 0);
        System.out.println("Result: " + res);
    }
}`,
  },
];
