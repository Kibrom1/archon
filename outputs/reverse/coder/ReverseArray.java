import java.util.Arrays;
import java.util.InputMismatchException;

/**
 * This class contains a method to reverse an input array of integers.
 * 
 * @author [Your Name]
 */
public final class ReverseArray {

    /**
     * Reverses the input array using two pointers, start and end.
     * The method checks for invalid inputs such as negative numbers or empty arrays.
     *
     * @param arr the input array to be reversed
     */
    public static void reverse(int[] arr){
        if (arr == null || arr.length == 0) {
            System.out.println("Input array cannot be empty or null.");
            return;
        }

        int start = 0;
        int end = arr.length - 1;

        while (start < end && !isValidIntArray(arr)) {
            try {
                // Swap elements at indices start and end
                int temp = arr[start];
                arr[start] = arr[end];
                arr[end] = temp;
            } catch (Exception e) {
                System.out.println("Invalid input processing error: " + e.getMessage());
                return;
            }

            // Increment start index and decrement end index
            start += 1;
            end -= 1;
        }
    }

    /**
     * Checks if the int array contains any negative numbers or zero.
     *
     * @param arr The array to check for invalid values.
     * @return true if the array is valid, false otherwise
     */
    public static boolean isValidIntArray(int[] arr) {
        for (int i : arr) {
            if (i <= 0) {
                return false;
            }
        }
        return true;
    }

    /**
     * Main method to test the reverse functionality.
     *
     * @param args command-line arguments
     */
    public static void main(String[] args) {
        Scanner scanner = new Scanner(System.in);

        try {
            System.out.print("Enter the size of the array: ");
            int size = scanner.nextInt();

            if (size <= 0) {
                throw new InputMismatchException();
            }

            // Read elements from user
            int[] inputArray = new int[size];
            for (int i = 0; i < size; i++) {
                System.out.print("Enter element " + (i + 1) + ": ");
                try {
                    inputArray[i] = scanner.nextInt();
                    if (inputArray[i] <= 0) {
                        System.out.println("Invalid input. Please enter a positive number.");
                        return;
                    }
                } catch (InputMismatchException e) {
                    System.out.println("Invalid input. Please enter an integer.");
                    i--;
                    scanner.next(); // clear invalid input
                    continue;
                }
            }

            reverse(inputArray);
            System.out.println("Reversed array:");
            System.out.println(Arrays.toString(inputArray));
        } catch (InputMismatchException e) {
            System.out.println(e.getMessage());
        }
    }
}
