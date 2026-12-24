package app.courtside.model;

import java.util.List;

/** @param sources what the answer was made from: "standings", "this game" */
public record AskAnswer(String question, String answer, String model, List<String> sources) {}
