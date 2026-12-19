use crate::models::QueueState;

#[derive(Default)]
pub struct QueueStore {
    state: QueueState,
}

impl QueueStore {
    pub fn get(&self) -> QueueState {
        self.state.clone()
    }

    pub fn update(&mut self, next: QueueState) -> QueueState {
        self.state = next.clone();
        next
    }
}
