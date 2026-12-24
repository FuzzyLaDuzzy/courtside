package app.courtside.ai;

/** A language model that answers one message at a time. */
interface Chat {

    String provider();

    String model();

    /**
     * @param system what the model should do
     * @param user what it should do it with
     * @param temperature 0 keeps to the most likely words
     * @throws AiException if there's no answer
     */
    String complete(String system, String user, int maxTokens, double temperature);
}
