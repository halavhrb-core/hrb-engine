from app.smoke import smoke_check


def main() -> None:
    result = smoke_check()
    print(result)


if __name__ == "__main__":
    main()
