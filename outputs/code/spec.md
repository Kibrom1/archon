# Specification
Topic: Write a code to reverse array of integers using Java

# Product Overview & Goals
## Target Audience
None
## Core Features & User Flows
## Technical Architecture (Include references to your canvas diagrams)
No canvas diagram is required as this is a straightforward algorithm.

## Component Breakdown & Data Models
### ReverseArrayIntegersJava

*   **Files to be created:**
    *   `ReverseArrayIntegersJava.java`
*   **Exact interfaces, export types, and database schemas (SQL/NoSQL):**
    No external interactions are required for this component
*   **Description:**
    A Java class named `ReverseArrayIntegersJava` that takes an array of integers, reverses the order, and returns a new reversed array.

## Language Manifest
```yaml
language: Java
language_version: 17
build_tool: Maven
build_file: pom.xml
run_command: mvn compile exec:java -Dexec.mainClass="ReverseArrayIntegersJava"
test_framework: JUnit 4
test_command: mvn test
```

Here's the implementation of `ReverseArrayIntegersJava` in Java:

```java
public class ReverseArrayIntegersJava {

    /**
     * Reverses the order of an array of integers.
     *
     * @param input the input array
     * @return a new array with the elements reversed
     */
    public static int[] reverse(int[] input) {
        int[] output = new int[input.length];
        for (int i = input.length - 1; i >= 0; i--) {
            output[i] = input[i];
        }
        return output;
    }

    public static void main(String[] args) throws java.lang.Exception {
        // Example usage
        int[] arr = {1, 2, 3, 4, 5};
        System.out.println("Original array: " + Arrays.toString(arr));
        int[] reversedArr = reverse(arr);
        System.out.println("Reversed array: " + Arrays.toString(reversedArr));
    }
}
```

Note that you'll need to ensure the Maven project is set up correctly to compile and run the `ReverseArrayIntegersJava` class. The provided spec doesn't cover project setup, and this example assumes a basic understanding of Java and Maven.