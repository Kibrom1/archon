from input_validation import InputValidator

def run():
    validator = InputValidator()
    print("Non-string length test:", validator.validate_not_length("123"))

if __name__ == "__main__":
    run()
