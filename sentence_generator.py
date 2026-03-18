import random

class SimpleUniqueSentenceGenerator:
    def __init__(self):
        self.subjects = ["dragon", "robot", "astronaut", "pirate", "unicorn", "phoenix", "ninja"]
        self.verbs = ["dances", "sings", "explores", "discovers", "chases", "builds", "writes"]
        self.adjectives = ["shimmering", "mysterious", "ancient", "fierce", "sparkling", "whispering"]
        self.prepositions = ["in", "on", "at", "by", "with", "for", "of", "to"]

    def _capitalize(self, word):
        return word.capitalize()

    def _add_article(self, noun):
        if noun[0] in 'aeiou':
            return 'an ' + noun
        return 'a ' + noun

    def generate_sentence(self):
        subject = random.choice(self.subjects)
        verb = random.choice(self.verbs)
        adjective = random.choice(self.adjectives)
        preposition = random.choice(self.prepositions)
        object_noun = random.choice(self.subjects)

        sentence = f"{self._capitalize(subject)} {verb}s {self._add_article(adjective)} {subject} {preposition} the {object_noun}."
        return sentence

# Generate and print a unique sentence
generator = SimpleUniqueSentenceGenerator()
print(generator.generate_sentence())