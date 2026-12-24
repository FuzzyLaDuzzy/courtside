package app.courtside.ai;

/** Stands in for a model in tests and demos (COURTSIDE_AI_PROVIDER=fake): repeats the first fact it's given. */
class DemoChat implements Chat {

    private static final String QUESTION = "Question:";

    @Override
    public String provider() {
        return "fake";
    }

    @Override
    public String model() {
        return "courtside-demo";
    }

    @Override
    public String complete(String system, String user, int maxTokens, double temperature) {
        String firstFact = user.lines().filter(line -> !line.isBlank()).findFirst().orElse("");
        int question = user.lastIndexOf(QUESTION);
        return question < 0
                ? "Demo story. A real model would write this from the data: " + firstFact
                : "Demo answer to “%s”. A real model would answer from: %s"
                        .formatted(user.substring(question + QUESTION.length()).strip(), firstFact);
    }
}
