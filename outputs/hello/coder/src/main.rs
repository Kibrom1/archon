macro_rules! input_validation {
    ($input:expr) => {{
        // Logic to validate non-string inputs goes here
        false
    }};
}

fn main() {
    let input = String::from("123");
    println!("Non-string length test: {}", input_validation!(input));
}
