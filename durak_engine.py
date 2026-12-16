import random
from dataclasses import dataclass, field

SUITS = ("S", "H", "D", "C")
RANKS = (6, 7, 8, 9, 10, 11, 12, 13, 14)
RANK_NAMES = {
    6: "6", 7: "7", 8: "8", 9: "9", 10: "10",
    11: "J", 12: "Q", 13: "K", 14: "A"
}
SUIT_NAMES = {"S": "♠", "H": "♥", "D": "♦", "C": "♣"}


def make_deck():
    return [f"{rank}{suit}" for suit in SUITS for rank in RANKS]


def card_rank(card):
    return int(card[:-1])


def card_suit(card):
    return card[-1]


def card_label(card):
    return f"{RANK_NAMES[card_rank(card)]}{SUIT_NAMES[card_suit(card)]}"


def beats(defense, attack, trump):
    attack_suit = card_suit(attack)
    defense_suit = card_suit(defense)

    if defense_suit == attack_suit:
        return card_rank(defense) > card_rank(attack)

    return defense_suit == trump and attack_suit != trump


@dataclass
class DurakGame:
    mode: str = "throw-in"
    rng: object = field(default_factory=random.Random)
    deck: list = field(default_factory=list)
    hands: dict = field(default_factory=dict)
    trump_card: str = ""
    trump: str = ""
    attacker: str = "A"
    defender: str = "B"
    table: list = field(default_factory=list)
    phase: str = "attack"
    taken: bool = False
    round_limit: int = 6
    status: str = "playing"
    loser: str = ""
    message: str = ""

    @classmethod
    def new(cls, mode="throw-in", seed=None):
        if mode not in ("throw-in", "transfer"):
            raise ValueError("Unknown Durak mode")

        game = cls(mode=mode, rng=random.Random(seed))
        game.deck = make_deck()
        game.rng.shuffle(game.deck)

        game.hands = {"A": [], "B": []}
        for _ in range(6):
            game.hands["A"].append(game.deck.pop(0))
            game.hands["B"].append(game.deck.pop(0))

        game.trump_card = game.deck[-1]
        game.trump = card_suit(game.trump_card)

        # The player holding the lowest trump makes the first attack.
        low_trumps = []
        for player in ("A", "B"):
            for card in game.hands[player]:
                if card_suit(card) == game.trump:
                    low_trumps.append((card_rank(card), player))

        if low_trumps:
            game.attacker = min(low_trumps)[1]
        else:
            game.attacker = game.rng.choice(("A", "B"))

        game.defender = "B" if game.attacker == "A" else "A"
        game._sort_hands()
        game._set_round_limit()
        game.message = "Game started"
        return game

    def _sort_hands(self):
        for player in ("A", "B"):
            self.hands[player].sort(
                key=lambda c: (card_suit(c) != self.trump,
                               SUITS.index(card_suit(c)),
                               card_rank(c))
            )

    def _set_round_limit(self):
        self.round_limit = min(6, len(self.hands[self.defender]))

    def _table_ranks(self):
        ranks = set()
        for pair in self.table:
            ranks.add(card_rank(pair["attack"]))
            if pair["defense"]:
                ranks.add(card_rank(pair["defense"]))
        return ranks

    def _draw_to_six(self):
        # The attacker draws first, then the defender.
        for player in (self.attacker, self.defender):
            while len(self.hands[player]) < 6 and self.deck:
                self.hands[player].append(self.deck.pop(0))
        self._sort_hands()

    def _finish_if_needed(self):
        if self.deck:
            return

        empty_a = len(self.hands["A"]) == 0
        empty_b = len(self.hands["B"]) == 0

        if empty_a and empty_b:
            self.status = "draw"
            self.loser = ""
        elif empty_a:
            self.status = "finished"
            self.loser = "B"
        elif empty_b:
            self.status = "finished"
            self.loser = "A"

    def _resolve_successful_defense(self):
        self.table.clear()
        old_defender = self.defender
        self.attacker = old_defender
        self.defender = "B" if self.attacker == "A" else "A"
        self.taken = False
        self.phase = "attack"
        self._set_round_limit()
        self._draw_to_six()
        self._finish_if_needed()
        self.message = "Defense successful"

    def _resolve_take(self):
        for pair in self.table:
            self.hands[self.defender].append(pair["attack"])
            if pair["defense"]:
                self.hands[self.defender].append(pair["defense"])

        self.table.clear()
        self.taken = False
        self.phase = "attack"
        self._set_round_limit()
        self._draw_to_six()
        self._finish_if_needed()
        self.message = "Defender took the cards"

    def act(self, player, action, card=None, target=None):
        if self.status != "playing":
            raise ValueError("Game is already finished")
        if player not in ("A", "B"):
            raise ValueError("Invalid player")

        if action == "attack":
            if player != self.attacker or self.phase not in ("attack", "taken"):
                raise ValueError("It is not your attack")

            if card not in self.hands[player]:
                raise ValueError("Card is not in your hand")

            if len(self.table) >= self.round_limit:
                raise ValueError("Attack limit reached")

            if self.table and card_rank(card) not in self._table_ranks():
                raise ValueError("Card rank must match a card on the table")

            self.hands[player].remove(card)
            self.table.append({"attack": card, "defense": None})
            self.message = "Attack"
            return self.state_for(player)

        if action == "defend":
            if player != self.defender or self.phase != "attack" or self.taken:
                raise ValueError("You cannot defend now")

            if card not in self.hands[player]:
                raise ValueError("Card is not in your hand")

            if isinstance(target, bool) or not isinstance(target, int):
                raise ValueError("Invalid target")

            if not 0 <= target < len(self.table):
                raise ValueError("Invalid target")

            pair = self.table[target]
            if pair["defense"] is not None:
                raise ValueError("This card is already defended")

            if not beats(card, pair["attack"], self.trump):
                raise ValueError("This card cannot beat the attack")

            self.hands[player].remove(card)
            pair["defense"] = card
            self.message = "Card defended"
            return self.state_for(player)

        if action == "transfer":
            if self.mode != "transfer":
                raise ValueError("Transfer mode is disabled")
            if player != self.defender or self.phase != "attack" or self.taken:
                raise ValueError("You cannot transfer now")
            if not self.table or any(p["defense"] for p in self.table):
                raise ValueError("Transfer is no longer possible")
            if card not in self.hands[player]:
                raise ValueError("Card is not in your hand")
            if card_rank(card) != card_rank(self.table[0]["attack"]):
                raise ValueError("Transfer card must have the same rank")
            if len(self.table) + 1 > self.round_limit:
                raise ValueError("Not enough cards for a transfer")

            self.hands[player].remove(card)
            self.table.append({"attack": card, "defense": None})
            self.attacker, self.defender = self.defender, self.attacker
            self._set_round_limit()
            self.message = "Attack transferred"
            return self.state_for(player)

        if action == "take":
            if player != self.defender or self.phase != "attack" or self.taken:
                raise ValueError("You cannot take now")
            if not any(pair["defense"] is None for pair in self.table):
                raise ValueError("All attacks are defended")

            self.taken = True
            self.phase = "taken"
            self.message = "Defender is taking cards"
            return self.state_for(player)

        if action == "pass":
            if player != self.attacker or self.phase not in ("attack", "taken"):
                raise ValueError("It is not your turn to finish the attack")

            if not self.table:
                raise ValueError("There are no cards on the table")

            if self.taken:
                self._resolve_take()
            elif all(pair["defense"] is not None for pair in self.table):
                self._resolve_successful_defense()
            else:
                raise ValueError("The defender must defend or take")

            return self.state_for(player)

        raise ValueError("Unknown action")

    def state_for(self, player):
        opponent = "B" if player == "A" else "A"
        return {
            "game": "durak",
            "mode": self.mode,
            "status": self.status,
            "loser": self.loser,
            "winner": (
                opponent if self.status == "finished" and self.loser == player
                else player if self.status == "finished" and self.loser == opponent
                else ""
            ),
            "you": player,
            "attacker": self.attacker,
            "defender": self.defender,
            "phase": self.phase,
            "taken": self.taken,
            "hand": list(self.hands[player]),
            "opponent_card_count": len(self.hands[opponent]),
            "table": [dict(pair) for pair in self.table],
            "deck_count": len(self.deck),
            "trump": self.trump,
            "trump_card": self.trump_card,
            "message": self.message,
        }
